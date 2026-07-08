import { describe, expect, it } from "vitest";

import { verifyEdges } from "@/lib/architecture/edges";
import type { IntendedArchitecture } from "@/lib/architecture/types";
import type { CodeFlowResult } from "@/lib/codeflow/types";

function intended(): IntendedArchitecture {
  return {
    nodes: [
      { id: "web", type: "frontend", label: "Web" },
      { id: "api", type: "worker", label: "API" },
      { id: "jobs", type: "queue", label: "Jobs" },
      { id: "users", type: "table", label: "Users" },
      { id: "invoices", type: "table", label: "Invoices" },
      { id: "auth", type: "auth", label: "Auth" },
    ],
    edges: [
      { from: "web", to: "users" }, // code-detected
      { from: "web", to: "invoices" }, // declared but NOT in code -> drift
      { from: "web", to: "auth" }, // code-detected
      { from: "api", to: "jobs" }, // binding (producer)
      { from: "jobs", to: "api" }, // binding (consumer)
    ],
  };
}

const cfJson = {
  workers: [{ name: "api", url: "https://api.x.workers.dev", bindings: [] }],
  queues: [{ name: "jobs", producerWorkers: ["api"], consumerWorkers: ["api"] }],
  buckets: [],
};
const sbJson = { tables: [{ name: "users" }], foreignKeys: [], auth: { providers: ["email"] } };

const code: CodeFlowResult = {
  detected: [
    {
      fromType: "frontend",
      toType: "table",
      toId: "users",
      confidence: "high",
      resolved: true,
      via: "",
    },
    { fromType: "frontend", toType: "auth", toId: "", confidence: "high", resolved: true, via: "" },
  ],
  detectorsRun: ["supabase-js-data-access"],
  stack: [],
  filesScanned: 1,
  warnings: [],
};

describe("verifyEdges — declared vs detected + synced bindings", () => {
  it("confirms code + binding flows; flags declared-but-uncoded as drift", () => {
    const r = verifyEdges(intended(), cfJson, sbJson, code);
    const s = (f: string, t: string) => r.statusByKey.get(`${f}->${t}`);

    expect(s("web", "users")).toBe("confirmed"); // detected in code
    expect(s("web", "auth")).toBe("confirmed"); // detected in code
    expect(s("web", "invoices")).toBe("drift"); // supabase ran, not detected
    expect(s("api", "jobs")).toBe("confirmed"); // producer binding
    expect(s("jobs", "api")).toBe("confirmed"); // consumer binding

    expect(r.summary.confirmed).toBe(4);
    expect(r.summary.drift).toBe(1);
  });

  it("safety rule: with no code source, code edges are unresolved (never a false drift)", () => {
    const r = verifyEdges(intended(), cfJson, sbJson, null);
    expect(r.statusByKey.get("web->users")).toBe("unresolved");
    expect(r.statusByKey.get("web->invoices")).toBe("unresolved");
    // binding edges still verify without any code scan
    expect(r.statusByKey.get("api->jobs")).toBe("confirmed");
  });

  it("flags detected-but-undeclared flows as unplanned", () => {
    const extra: CodeFlowResult = {
      ...code,
      detected: [
        ...code.detected,
        {
          fromType: "frontend",
          toType: "table",
          toId: "audit_log",
          confidence: "high",
          resolved: true,
          via: "supabase.from('audit_log')",
        },
      ],
    };
    const r = verifyEdges(intended(), cfJson, sbJson, extra);
    expect(r.summary.unplanned).toBe(1);
    expect(r.issues.some((i) => i.severity === "unplanned" && /audit_log/.test(i.message))).toBe(
      true,
    );
  });

  it("flags a binding that doesn't exist as drift", () => {
    const cfNoProducer = {
      ...cfJson,
      queues: [{ name: "jobs", producerWorkers: [], consumerWorkers: ["api"] }],
    };
    const r = verifyEdges(intended(), cfNoProducer, sbJson, code);
    expect(r.statusByKey.get("api->jobs")).toBe("drift"); // api isn't a producer of jobs
  });
});
