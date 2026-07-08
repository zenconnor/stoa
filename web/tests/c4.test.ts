import { describe, expect, it } from "vitest";

import {
  deriveC4,
  parseC4Groups,
  type C4Relationship,
  type EdgeStatus,
} from "@/lib/architecture/c4";
import { parseBlueprint } from "@/lib/architecture/parse";
import type { IntendedArchitecture } from "@/lib/architecture/types";

// A representative app: SPA -> internal API -> tables/bucket/queue + external
// auth/stripe, plus an async worker behind the queue.
function fixture(): IntendedArchitecture {
  return {
    nodes: [
      { id: "web", type: "frontend", label: "Web" },
      { id: "api", type: "service", label: "API" },
      { id: "stripe", type: "service", label: "Stripe" },
      { id: "auth", type: "auth", label: "Auth" },
      { id: "users", type: "table", label: "users" },
      { id: "orders", type: "table", label: "orders" },
      { id: "items", type: "table", label: "items" },
      { id: "uploads", type: "bucket", label: "uploads" },
      { id: "jobs", type: "queue", label: "jobs" },
      { id: "mailer", type: "worker", label: "mailer" },
    ],
    edges: [
      { from: "web", to: "api" },
      { from: "web", to: "auth" },
      { from: "api", to: "users" },
      { from: "api", to: "orders" },
      { from: "api", to: "items" },
      { from: "api", to: "stripe" },
      { from: "api", to: "uploads" },
      { from: "api", to: "jobs" },
      { from: "jobs", to: "mailer" },
    ],
  };
}

const rel = (rels: C4Relationship[], from: string, to: string) =>
  rels.find((r) => r.from === from && r.to === to);

describe("deriveC4 — grouping & classification", () => {
  it("collapses data stores by kind and marks externals", () => {
    const m = deriveC4(fixture());
    const g = (id: string) => m.groups.find((x) => x.id === id);

    // tables collapse into one Database container
    expect(g("database")?.kind).toBe("datastore");
    expect(g("database")?.members.sort()).toEqual(["items", "orders", "users"]);
    expect(g("object-storage")?.members).toEqual(["uploads"]);
    expect(g("message-bus")?.members).toEqual(["jobs"]);

    // auth + a sink service are external software systems; the API is internal
    expect(g("auth")?.external).toBe(true);
    expect(g("stripe")?.external).toBe(true); // service with no out-edges
    expect(g("api")?.external).toBe(false); // service that calls into the app
    expect(g("web")?.kind).toBe("container");
  });

  it("aggregates fan-out: web/api → many tables becomes one container edge", () => {
    const m = deriveC4(fixture());
    const apiDb = rel(m.containerRelationships, "api", "database");
    expect(apiDb?.count).toBe(3); // users + orders + items collapsed
    expect(rel(m.containerRelationships, "web", "api")?.count).toBe(1);
    expect(rel(m.containerRelationships, "message-bus", "mailer")?.count).toBe(1);
  });

  it("Context level collapses internals into the system, keeping externals", () => {
    const m = deriveC4(fixture());
    // internal↔internal edges disappear; only system↔external remain
    expect(rel(m.contextRelationships, "system", "auth")?.count).toBe(1);
    expect(rel(m.contextRelationships, "system", "stripe")?.count).toBe(1);
    expect(rel(m.contextRelationships, "system", "database")).toBeUndefined();
    expect(m.contextRelationships.every((r) => r.from === "system" || r.to === "system")).toBe(
      true,
    );
  });
});

describe("deriveC4 — status-preserving collapse", () => {
  it("a drifting member edge makes the whole bundle anomalous with worst status", () => {
    const status = new Map<string, EdgeStatus>([
      ["api->users", "drift"],
      ["api->orders", "confirmed"],
      ["api->items", "confirmed"],
    ]);
    const m = deriveC4(fixture(), { statusByKey: status });
    const apiDb = rel(m.containerRelationships, "api", "database");
    expect(apiDb?.status).toBe("drift");
    expect(apiDb?.anomalous).toBe(true);
    // a clean bundle is not flagged
    expect(rel(m.containerRelationships, "web", "api")?.anomalous).toBe(false);
  });
});

describe("deriveC4 — explicit groups override the heuristic", () => {
  it("moves nodes into a declared group", () => {
    const explicit = parseC4Groups(
      ["```stoa", 'group email "Email" = jobs, mailer', "```"].join("\n"),
    );
    const m = deriveC4(fixture(), { explicit });
    const email = m.groups.find((g) => g.id === "email");
    expect(email?.members.sort()).toEqual(["jobs", "mailer"]);
    // jobs no longer lands in message-bus
    expect(m.groups.find((g) => g.id === "message-bus")).toBeUndefined();
    // api -> jobs is now api -> email; jobs -> mailer is intra-group (gone)
    expect(rel(m.containerRelationships, "api", "email")?.count).toBe(1);
    expect(rel(m.containerRelationships, "email", "email")).toBeUndefined();
  });
});

describe("parseC4Groups — backward compatible", () => {
  it("the core parser ignores group lines (no spurious nodes)", () => {
    const md = ["```stoa", "frontend:web", 'group email "Email" = jobs, mailer', "```"].join("\n");
    expect(parseBlueprint(md).nodes.map((n) => n.id)).toEqual(["web"]);
    const g = parseC4Groups(md);
    expect(g.byNode.get("jobs")).toBe("email");
    expect(g.label.get("email")).toBe("Email");
  });
});

describe("deriveC4 — modularity as a metric", () => {
  const twoClusters = (): IntendedArchitecture => ({
    nodes: ["a1", "a2", "a3", "b1", "b2", "b3"].map((id) => ({ id, type: "service", label: id })),
    // two triangles joined by a single bridge a1-b1
    edges: [
      { from: "a1", to: "a2" },
      { from: "a2", to: "a3" },
      { from: "a3", to: "a1" },
      { from: "b1", to: "b2" },
      { from: "b2", to: "b3" },
      { from: "b3", to: "b1" },
      { from: "a1", to: "b1" },
    ],
  });

  it("scores a clean two-cluster partition higher than lumping all into one", () => {
    const clustered = parseC4Groups(
      ["```stoa", 'group a "A" = a1, a2, a3', 'group b "B" = b1, b2, b3', "```"].join("\n"),
    );
    const lumped = parseC4Groups(
      ["```stoa", 'group all "All" = a1, a2, a3, b1, b2, b3', "```"].join("\n"),
    );

    const qClustered = deriveC4(twoClusters(), { explicit: clustered }).modularity;
    const qLumped = deriveC4(twoClusters(), { explicit: lumped }).modularity;

    expect(qLumped).toBeCloseTo(0, 5); // one community → Q = 0
    expect(qClustered).toBeGreaterThan(0.3); // well-separated clusters
    expect(qClustered).toBeGreaterThan(qLumped);
  });
});
