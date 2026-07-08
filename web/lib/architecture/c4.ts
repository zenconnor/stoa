// Lift a flat stoa architecture into the C4 abstraction (System Context →
// Container → Component) — see docs/c4-grouping-design.md.
//
// `deriveC4` classifies each node, groups them into Level-2 containers
// (data stores collapse by kind; externals become software systems; explicit
// `group` declarations override), aggregates edges between groups in a
// STATUS-PRESERVING way (worst member status wins, anomalies are flagged so they
// can break out on render), exposes the Context (L1) and Container (L2) levels,
// and scores the partition with Newman modularity (how cleanly it groups — a
// reportable proxy for architectural health).
//
// Pure / no Node APIs, so it is safe on client and server.

import { extractBlueprintBlock } from "./parse";
import type { IntendedArchitecture } from "./types";

// ---- C4 classification ----------------------------------------------------

export type C4Kind = "container" | "datastore" | "softwareSystem";

/** A Level-2 element: an app container, a data-store container, or an external system. */
export interface C4Group {
  id: string;
  label: string;
  kind: C4Kind;
  /** True for external software systems (outside the system-in-focus). */
  external: boolean;
  /** Node ids that collapse into this group (the Level-3 components). */
  members: string[];
  /** stoa type of the first member — a hint for rendering/tiering. */
  repType: string;
}

/** An aggregated relationship between two groups (or system/external at L1). */
export interface C4Relationship {
  from: string;
  to: string;
  /** Number of underlying node→node edges this represents. */
  count: number;
  /** Worst status among the underlying edges (drift > unplanned > unresolved > unknown > ok). */
  status: EdgeStatus;
  /** True if any underlying edge is drift/unplanned — should break out of the bundle on render. */
  anomalous: boolean;
}

export interface C4Model {
  /** Level-2 containers + external software systems. */
  groups: C4Group[];
  /** Level-2: relationships between containers/externals. */
  containerRelationships: C4Relationship[];
  /** Level-1: the system-in-focus vs external software systems. */
  contextRelationships: C4Relationship[];
  /** Id of the synthetic system-in-focus node (collapses all internal containers). */
  systemId: string;
  /** Newman modularity Q of the grouping (−0.5…1). Higher = cleaner boundaries. */
  modularity: number;
}

export type EdgeStatus =
  | "confirmed"
  | "verified"
  | "drift"
  | "unplanned"
  | "unresolved"
  | "unknown"
  | "none";

const SYSTEM_ID = "system";

// Data-store node types collapse into shared containers by kind.
const DATASTORE_GROUP: Record<string, { id: string; label: string }> = {
  table: { id: "database", label: "Database" },
  rpc: { id: "database", label: "Database" },
  database: { id: "database", label: "Database" },
  bucket: { id: "object-storage", label: "Object Storage" },
  storage: { id: "object-storage", label: "Object Storage" },
  queue: { id: "message-bus", label: "Message Bus" },
};

const STATUS_RANK: Record<string, number> = {
  drift: 5,
  unplanned: 4,
  unresolved: 3,
  unknown: 2,
  none: 1,
  confirmed: 0,
  verified: 0,
};

function worst(a: EdgeStatus, b: EdgeStatus): EdgeStatus {
  return (STATUS_RANK[b] ?? 1) > (STATUS_RANK[a] ?? 1) ? b : a;
}

// ---- Explicit groups (optional, backward-compatible DSL extension) ---------

// `group <id> "Label" = member1, member2, ...`  — ignored by the core parser
// (no `->`, no token match), read here.
const GROUP_RE = /^group\s+([A-Za-z0-9_-]+)\s+"([^"]*)"\s*=\s*(.+)$/;

export interface ExplicitGroups {
  byNode: Map<string, string>; // node id -> group id
  label: Map<string, string>; // group id -> label
}

export function parseC4Groups(md: string): ExplicitGroups {
  const block = extractBlueprintBlock(md) ?? "";
  const byNode = new Map<string, string>();
  const label = new Map<string, string>();
  for (const raw of block.split("\n")) {
    const m = raw.trim().match(GROUP_RE);
    if (!m) continue;
    const [, gid, glabel, members] = m;
    label.set(gid, glabel || gid);
    for (const member of members
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)) {
      byNode.set(member, gid);
    }
  }
  return { byNode, label };
}

// ---- Derivation -----------------------------------------------------------

export interface DeriveOpts {
  /** Edge verification statuses keyed `${from}->${to}` (from edges.ts). */
  statusByKey?: Map<string, EdgeStatus>;
  /** Explicit group assignments (parseC4Groups), overriding the heuristic. */
  explicit?: ExplicitGroups;
}

export function deriveC4(arch: IntendedArchitecture, opts: DeriveOpts = {}): C4Model {
  const labelById = new Map(arch.nodes.map((n) => [n.id, n.label || n.id]));

  // out-degree, to tell an internal `service` (calls into the app) from an
  // external SaaS sink (the app calls it, it doesn't call back).
  const outDeg = new Map<string, number>();
  for (const n of arch.nodes) outDeg.set(n.id, 0);
  for (const e of arch.edges) outDeg.set(e.from, (outDeg.get(e.from) ?? 0) + 1);

  const explicit = opts.explicit;

  // Assign every node to a group, and remember each group's kind/label/external.
  const groups = new Map<string, C4Group>();
  const groupOf = new Map<string, string>();

  const ensure = (id: string, label: string, kind: C4Kind, external: boolean, repType: string) => {
    let g = groups.get(id);
    if (!g) {
      g = { id, label, kind, external, members: [], repType };
      groups.set(id, g);
    }
    return g;
  };

  for (const node of arch.nodes) {
    const type = node.type;
    let gid: string;
    let glabel: string;
    let kind: C4Kind;
    let external: boolean;

    if (explicit?.byNode.has(node.id)) {
      gid = explicit.byNode.get(node.id)!;
      glabel = explicit.label.get(gid) ?? gid;
      // Explicit groups are internal containers unless every member is external;
      // keep it simple: explicit groups are containers.
      kind = "container";
      external = false;
    } else if (DATASTORE_GROUP[type]) {
      gid = DATASTORE_GROUP[type].id;
      glabel = DATASTORE_GROUP[type].label;
      kind = "datastore";
      external = false;
    } else if (type === "auth" || (type === "service" && (outDeg.get(node.id) ?? 0) === 0)) {
      // External software system (auth provider, or a service the app only calls).
      gid = node.id;
      glabel = labelById.get(node.id) ?? node.id;
      kind = "softwareSystem";
      external = true;
    } else {
      // Internal container (frontend, worker, function, edge_function, internal service).
      gid = node.id;
      glabel = labelById.get(node.id) ?? node.id;
      kind = "container";
      external = false;
    }

    ensure(gid, glabel, kind, external, type).members.push(node.id);
    groupOf.set(node.id, gid);
  }

  // Aggregate edges between groups (status-preserving).
  const rel = new Map<string, C4Relationship>();
  const addRel = (from: string, to: string, status: EdgeStatus) => {
    if (from === to) return;
    const key = `${from}->${to}`;
    const anomalous = status === "drift" || status === "unplanned";
    const existing = rel.get(key);
    if (existing) {
      existing.count += 1;
      existing.status = worst(existing.status, status);
      existing.anomalous = existing.anomalous || anomalous;
    } else {
      rel.set(key, { from, to, count: 1, status, anomalous });
    }
  };

  for (const e of arch.edges) {
    const ga = groupOf.get(e.from);
    const gb = groupOf.get(e.to);
    if (!ga || !gb) continue;
    const status = opts.statusByKey?.get(`${e.from}->${e.to}`) ?? "none";
    addRel(ga, gb, status);
  }

  // Level-1 (Context): collapse internal containers into the single system node.
  const toContext = (gid: string) => (groups.get(gid)?.external ? gid : SYSTEM_ID);
  const ctx = new Map<string, C4Relationship>();
  for (const r of rel.values()) {
    const from = toContext(r.from);
    const to = toContext(r.to);
    if (from === to) continue;
    const key = `${from}->${to}`;
    const existing = ctx.get(key);
    if (existing) {
      existing.count += r.count;
      existing.status = worst(existing.status, r.status);
      existing.anomalous = existing.anomalous || r.anomalous;
    } else {
      ctx.set(key, { from, to, count: r.count, status: r.status, anomalous: r.anomalous });
    }
  }

  return {
    groups: [...groups.values()],
    containerRelationships: [...rel.values()],
    contextRelationships: [...ctx.values()],
    systemId: SYSTEM_ID,
    modularity: modularity(arch, groupOf),
  };
}

// Newman modularity Q for the node→group partition, on the undirected graph:
//   Q = Σ_c [ L_c / m − (k_c / 2m)^2 ]
function modularity(arch: IntendedArchitecture, groupOf: Map<string, string>): number {
  const m = arch.edges.length;
  if (m === 0) return 0;

  const deg = new Map<string, number>(); // undirected degree
  for (const e of arch.edges) {
    deg.set(e.from, (deg.get(e.from) ?? 0) + 1);
    deg.set(e.to, (deg.get(e.to) ?? 0) + 1);
  }

  const intra = new Map<string, number>(); // edges fully inside a group
  const vol = new Map<string, number>(); // sum of degrees in a group
  for (const [node, g] of groupOf) vol.set(g, (vol.get(g) ?? 0) + (deg.get(node) ?? 0));
  for (const e of arch.edges) {
    const ga = groupOf.get(e.from);
    const gb = groupOf.get(e.to);
    if (ga && ga === gb) intra.set(ga, (intra.get(ga) ?? 0) + 1);
  }

  let q = 0;
  const twoM = 2 * m;
  for (const g of new Set(groupOf.values())) {
    const lc = intra.get(g) ?? 0;
    const kc = vol.get(g) ?? 0;
    q += lc / m - (kc / twoM) ** 2;
  }
  return q;
}
