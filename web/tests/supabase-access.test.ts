import { afterEach, describe, expect, it, vi } from "vitest";

import { getApiKeys, getResources, listProjects } from "@/lib/supabase/client";

// Supabase Management API returns results unwrapped; sbFetch reads res.text().
const sbOk = (body: unknown) => ({ ok: true, status: 200, text: async () => JSON.stringify(body) });
const sbErr = (status: number, message: string) => ({
  ok: false,
  status,
  text: async () => JSON.stringify({ message }),
});

function route(router: (url: string) => unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown) => router(String(url)) as Response),
  );
}
afterEach(() => vi.unstubAllGlobals());

describe("Supabase access — projects + keys", () => {
  it("listProjects parses projects", async () => {
    route(() => sbOk([{ id: "ref1", name: "Proj", region: "us-east", organization_id: "o1" }]));
    expect(await listProjects("t")).toEqual([
      { ref: "ref1", name: "Proj", region: "us-east", organizationId: "o1" },
    ]);
  });

  it("getApiKeys returns the anon and service_role keys", async () => {
    route(() =>
      sbOk([
        { name: "anon", api_key: "anon-k" },
        { name: "service_role", api_key: "svc-k" },
      ]),
    );
    expect(await getApiKeys("t", "ref")).toEqual({ anon: "anon-k", serviceRole: "svc-k" });
  });
});

describe("Supabase access — getResources", () => {
  it("introspects schema (tables/FKs/functions), edge functions, storage and auth", async () => {
    route((url) => {
      if (url.endsWith("/database/query"))
        return sbOk([
          {
            schema: {
              tables: [
                {
                  name: "users",
                  rls: true,
                  columns: [{ name: "id", type: "uuid", nullable: false, pk: true }],
                },
              ],
              foreignKeys: [
                { fromTable: "posts", fromColumn: "uid", toTable: "users", toColumn: "id" },
              ],
              functions: [{ name: "count_posts", returns: "integer", args: "" }],
            },
          },
        ]);
      if (url.endsWith("/functions"))
        return sbOk([{ slug: "send", name: "send", status: "active", version: 1 }]);
      if (url.endsWith("/storage/buckets")) return sbOk([{ name: "avatars", public: true }]);
      if (url.endsWith("/config/auth"))
        return sbOk({ external_email_enabled: true, external_google_enabled: true });
      return sbErr(404, "nope");
    });

    const r = await getResources("t", "ref");

    expect(r.tables[0].name).toBe("users");
    expect(r.tables[0].rls).toBe(true);
    expect(r.tables[0].columns[0]).toMatchObject({ name: "id", pk: true });
    expect(r.foreignKeys[0]).toMatchObject({ fromTable: "posts", toTable: "users" });
    expect(r.functions[0].name).toBe("count_posts");
    expect(r.edgeFunctions[0].slug).toBe("send");
    expect(r.edgeFunctions[0].url).toContain("/functions/v1/send");
    expect(r.buckets[0].name).toBe("avatars");
    expect(r.auth?.providers).toContain("email");
    expect(r.auth?.providers).toContain("google");
  });
});
