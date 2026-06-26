import { describe, expect, it } from "vitest";

import { generateBlueprintMarkdown } from "@/lib/architecture/template";
import { extractBlueprintBlock, parseBlueprint } from "@/lib/architecture/parse";

// The MVP "Scaffold a starter" path must ALWAYS produce a renderable blueprint,
// even with no synced Cloudflare/Supabase data (the connection-free case).
describe("generateBlueprintMarkdown — always yields a parseable ```stoa block", () => {
  it("with no synced resources, still emits a valid 1-node starter", () => {
    const md = generateBlueprintMarkdown(null, null);
    expect(extractBlueprintBlock(md)).not.toBeNull(); // exactly one stoa block
    const { nodes } = parseBlueprint(md);
    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toMatchObject({ id: "web", type: "frontend" });
  });

  it("round-trips synced resources into nodes + edges", () => {
    const md = generateBlueprintMarkdown(
      {
        workers: [{ name: "api" }],
        queues: [{ name: "jobs", producerWorkers: ["api"], consumerWorkers: ["api"] }],
        buckets: [{ name: "uploads" }],
      },
      { tables: [{ name: "users" }], auth: { providers: ["email"] } },
    );

    const { nodes, edges } = parseBlueprint(md);
    const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));

    expect(byId.web.type).toBe("frontend");
    expect(byId.api.type).toBe("worker");
    expect(byId.jobs.type).toBe("queue");
    expect(byId.uploads.type).toBe("storage");
    expect(byId.users.type).toBe("table");
    expect(byId.auth.type).toBe("auth");

    // producer + consumer edges both present
    expect(edges).toContainEqual({ from: "web", to: "api" });
    expect(edges).toContainEqual({ from: "api", to: "jobs" });
    expect(edges).toContainEqual({ from: "jobs", to: "api" });
  });

  it("emits exactly one ```stoa block (no stray fences to confuse the parser)", () => {
    const md = generateBlueprintMarkdown({ workers: [{ name: "api" }] }, null);
    expect(md.match(/```stoa/g)).toHaveLength(1);
    expect(md.match(/```/g)).toHaveLength(2); // opening + closing only
  });
});
