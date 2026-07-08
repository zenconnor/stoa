import { afterEach, describe, expect, it, vi } from "vitest";

import { getResources, listAccounts, verifyToken } from "@/lib/cloudflare/client";

// Cloudflare wraps results as { success, result }. GraphQL returns { data }.
const cfOk = (result: unknown) => ({
  ok: true,
  status: 200,
  json: async () => ({ success: true, result }),
});
const cfErr = (status: number, message: string) => ({
  ok: false,
  status,
  json: async () => ({ success: false, errors: [{ message }] }),
});
const gql = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ data }) });

function route(router: (url: string) => unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown) => router(String(url)) as Response),
  );
}
afterEach(() => vi.unstubAllGlobals());

describe("Cloudflare access — token + account", () => {
  it("verifyToken accepts active tokens and rejects others", async () => {
    route(() => cfOk({ status: "active" }));
    await expect(verifyToken("t")).resolves.toBeUndefined();

    route(() => cfOk({ status: "disabled" }));
    await expect(verifyToken("t")).rejects.toThrow(/disabled/);
  });

  it("listAccounts parses the account list", async () => {
    route(() => cfOk([{ id: "a1", name: "Acme" }]));
    expect(await listAccounts("t")).toEqual([{ id: "a1", name: "Acme" }]);
  });
});

describe("Cloudflare access — getResources", () => {
  it("gathers workers (with bindings + URL), queues (with backlog) and buckets", async () => {
    route((url) => {
      if (url.endsWith("/workers/scripts"))
        return cfOk([{ id: "api", modified_on: "x", usage_model: "bundled" }]);
      if (url.endsWith("/workers/subdomain")) return cfOk({ subdomain: "team" });
      if (url.includes("/workers/scripts/api/settings"))
        return cfOk({
          bindings: [{ type: "queue", name: "JOBS", queue_name: "jobs" }],
          compatibility_date: "2024-01-01",
          usage_model: "bundled",
        });
      if (url.includes("/workers/scripts/api/subdomain")) return cfOk({ enabled: true });
      if (url.endsWith("/queues"))
        return cfOk([
          {
            queue_id: "q1",
            queue_name: "jobs",
            producers: [{ script: "api" }],
            consumers: [{ script: "api" }],
            producers_total_count: 1,
            consumers_total_count: 1,
          },
        ]);
      if (url.endsWith("/r2/buckets"))
        return cfOk({ buckets: [{ name: "uploads", creation_date: "x" }] });
      if (url.endsWith("/graphql"))
        return gql({
          viewer: {
            accounts: [
              {
                queuesBacklogAdaptiveGroups: [
                  { avg: { messages: 5, bytes: 100 }, dimensions: { queueID: "q1" } },
                ],
              },
            ],
          },
        });
      return cfErr(404, "nope");
    });

    const r = await getResources("t", "acct");

    expect(r.workers.map((w) => w.name)).toEqual(["api"]);
    expect(r.workers[0].url).toBe("https://api.team.workers.dev");
    expect(r.workers[0].bindings?.some((b) => b.type === "queue" && b.target === "jobs")).toBe(
      true,
    );
    expect(r.queues[0].name).toBe("jobs");
    expect(r.queues[0].producerCount).toBe(1);
    expect(r.queues[0].backlogMessages).toBe(5);
    expect(r.buckets.map((b) => b.name)).toEqual(["uploads"]);
    expect(r.warnings).toEqual([]);
  });

  it("degrades per-resource: a failing endpoint becomes a warning, others still load", async () => {
    route((url) => {
      if (url.endsWith("/workers/scripts")) return cfErr(403, "no perms");
      if (url.endsWith("/queues")) return cfOk([]);
      if (url.endsWith("/r2/buckets")) return cfOk({ buckets: [] });
      if (url.endsWith("/graphql")) return gql({});
      return cfErr(404, "nope");
    });

    const r = await getResources("t", "acct");
    expect(r.workers).toEqual([]);
    expect(r.warnings.some((w) => /Workers/.test(w))).toBe(true);
  });
});
