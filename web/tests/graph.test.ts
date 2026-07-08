import { describe, expect, it } from "vitest";

import { resourcesToArchitecture as cfGraph } from "@/lib/cloudflare/graph";
import { sampleResources as cfSample } from "@/lib/cloudflare/sample";
import { resourcesToArchitecture as sbGraph } from "@/lib/supabase/graph";
import { sampleResources as sbSample } from "@/lib/supabase/sample";
import { parseBlueprint } from "@/lib/architecture/parse";
import type { Sources } from "@/lib/architecture/verify";
import { verify } from "@/lib/architecture/verify";

describe("resource → graph mapping", () => {
  it("maps Cloudflare resources to nodes + producer/consumer edges", () => {
    const a = cfGraph(cfSample(), "acct");
    const tiers = new Set(a.nodes.map((n) => n.tier));
    expect(tiers.has("worker")).toBe(true);
    expect(tiers.has("queue")).toBe(true);
    expect(tiers.has("storage")).toBe(true);
    expect(
      a.edges.some(
        (e) =>
          e.from === "worker:api-gateway" && e.to === "queue:image-jobs" && e.label === "produce",
      ),
    ).toBe(true);
  });

  it("maps Supabase schema to table nodes + foreign-key edges", () => {
    const a = sbGraph(sbSample(), "proj");
    expect(a.nodes.some((n) => n.tier === "table" && n.label === "users")).toBe(true);
    // sample FK: projects.owner_id -> users
    expect(a.edges.some((e) => e.from === "table:projects" && e.to === "table:users")).toBe(true);
  });
});

describe("verify — node status against the system graph", () => {
  it("marks declared nodes verified when present and drift when missing", () => {
    const intended = parseBlueprint(
      "```stoa\nfrontend:web\nweb -> worker:api\nweb -> worker:ghost\n```",
    );
    const sources: Sources = {
      code: { hasClient: true },
      cf: { workers: new Set(["api"]), queues: new Set(), buckets: new Set() },
      sb: null,
    };
    const r = verify(intended, sources, { sample: false, verifiedAt: "t" });
    const st = Object.fromEntries(r.architecture.nodes.map((n) => [n.id, n.status]));

    expect(st.web).toBe("verified"); // frontend detected
    expect(st.api).toBe("verified"); // exists in cloudflare
    expect(st.ghost).toBe("drift"); // declared, absent from cloudflare
  });
});
