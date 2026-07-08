"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import ArchitectureGraph from "@/components/ArchitectureGraph";
import type { C4Group, C4Model, C4Relationship } from "@/lib/architecture/c4";
import type { IntendedEdge, IntendedNode } from "@/lib/architecture/types";
import type { ArchEdge, ArchNode, Architecture, Tier } from "@/lib/types";

interface C4Response {
  blueprintFileExists: boolean;
  hasStoaBlock: boolean;
  blueprintPath?: string;
  nodeCount?: number;
  edgeCount?: number;
  model: C4Model | null;
  nodes?: IntendedNode[];
  edges?: IntendedEdge[];
}

type Level = "container" | "context";

// ---- type → render tier ---------------------------------------------------

const TYPE_TIER: Record<string, Tier> = {
  frontend: "client",
  service: "service",
  function: "function",
  worker: "worker",
  queue: "queue",
  storage: "storage",
  table: "table",
  rpc: "rpc",
  edge_function: "edge_function",
  bucket: "sb_storage",
  auth: "auth",
  database: "database",
};
const tierForType = (t: string): Tier => TYPE_TIER[t] ?? "service";

function tierForGroup(g: C4Group): Tier {
  if (g.kind === "datastore") {
    if (g.id === "object-storage") return "storage";
    if (g.id === "message-bus") return "queue";
    return "database";
  }
  if (g.kind === "softwareSystem") return g.repType === "auth" ? "auth" : "service";
  return tierForType(g.repType);
}

function techForGroup(g: C4Group): string {
  if (g.external) return "external system";
  if (g.kind === "datastore") {
    const noun = g.id === "object-storage" ? "bucket" : g.id === "message-bus" ? "queue" : "table";
    const n = g.members.length;
    return `${n} ${noun}${n === 1 ? "" : "s"}`;
  }
  return g.repType;
}

function relToEdge(r: C4Relationship): ArchEdge {
  return {
    from: r.from,
    to: r.to,
    label: r.count > 1 ? `×${r.count}` : "",
    kind: "http",
    status: r.anomalous ? "drift" : undefined,
  };
}

// L1 — System Context: the system box + external software systems.
function contextArchitecture(model: C4Model): Architecture {
  const nodes: ArchNode[] = [
    {
      id: model.systemId,
      label: "System",
      tier: "service",
      tech: "this application",
      column: 0,
      meta: {},
    },
    ...model.groups
      .filter((g) => g.external)
      .map((g) => ({
        id: g.id,
        label: g.label,
        tier: tierForGroup(g),
        tech: "external system",
        column: 0,
        meta: {},
      })),
  ];
  return {
    app: "C4 — System Context",
    scannedAt: "",
    nodes,
    edges: model.contextRelationships.map(relToEdge),
  };
}

// L2 — Containers (always collapsed). Multi-member groups get a "▸" affordance;
// clicking one opens the drill-in modal rather than expanding in place, so the
// main diagram stays uncluttered.
function containerArchitecture(model: C4Model): Architecture {
  const nodes: ArchNode[] = model.groups.map((g) => {
    const expandable = g.members.length > 1;
    return {
      id: g.id,
      label: g.label,
      tier: tierForGroup(g),
      tech: expandable ? `${techForGroup(g)} ▸` : techForGroup(g),
      column: 0,
      meta: {},
    };
  });
  return {
    app: "C4 — Containers",
    scannedAt: "",
    nodes,
    edges: model.containerRelationships.map(relToEdge),
  };
}

// ---- drill-in detail (the pop-up) -----------------------------------------

interface Detail {
  group: C4Group;
  subtitle: string;
  subArch: Architecture; // the members, grouped, with their internal (FK) links
  inbound: { label: string; count: number }[];
  outbound: { label: string; count: number }[];
  internalCount: number;
}

// Build a focused, *grouped* view of one container's internals from the original
// graph: the members alone (so they always lay out together) plus their internal
// links, and a summary of who reaches in / what they call out to.
function buildDetail(
  model: C4Model,
  nodes: IntendedNode[],
  edges: IntendedEdge[],
  gid: string,
): Detail | null {
  const group = model.groups.find((g) => g.id === gid);
  if (!group) return null;

  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const members = group.members.map((id) => nodeById.get(id)).filter(Boolean) as IntendedNode[];
  const memberSet = new Set(group.members);
  const groupOfNode = new Map<string, string>();
  for (const g of model.groups) for (const m of g.members) groupOfNode.set(m, g.id);
  const labelOf = (id: string) => model.groups.find((g) => g.id === id)?.label ?? id;

  const internal: { from: string; to: string }[] = [];
  const inbound = new Map<string, number>();
  const outbound = new Map<string, number>();
  for (const e of edges) {
    const fIn = memberSet.has(e.from);
    const tIn = memberSet.has(e.to);
    if (fIn && tIn) internal.push({ from: e.from, to: e.to });
    else if (tIn) {
      const g = groupOfNode.get(e.from) ?? e.from;
      inbound.set(g, (inbound.get(g) ?? 0) + 1);
    } else if (fIn) {
      const g = groupOfNode.get(e.to) ?? e.to;
      outbound.set(g, (outbound.get(g) ?? 0) + 1);
    }
  }

  const subArch: Architecture = {
    app: group.label,
    scannedAt: "",
    nodes: members.map((n) => ({
      id: n.id,
      label: n.label,
      tier: tierForType(n.type),
      tech: n.type,
      column: 0,
      meta: {},
    })),
    edges: internal.map((e) => ({ from: e.from, to: e.to, kind: "http" as const, label: "" })),
  };

  const toList = (m: Map<string, number>) =>
    [...m.entries()]
      .map(([id, count]) => ({ label: labelOf(id), count }))
      .sort((a, b) => b.count - a.count);

  return {
    group,
    subtitle: group.kind === "datastore" ? techForGroup(group) : `${members.length} components`,
    subArch,
    inbound: toList(inbound),
    outbound: toList(outbound),
    internalCount: internal.length,
  };
}

// ---- page -----------------------------------------------------------------

export default function C4Page() {
  const [data, setData] = useState<C4Response | null>(null);
  const [level, setLevel] = useState<Level>("container");
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generate = useCallback(async () => {
    setBusy(true);
    setError(null);
    setSelected(null);
    try {
      const res = await fetch("/api/c4");
      const body = (await res.json()) as C4Response;
      if (!res.ok) throw new Error("Failed to generate the C4 model.");
      setData(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to generate the C4 model.");
    } finally {
      setBusy(false);
    }
  }, []);

  const model = data?.model ?? null;

  const switchLevel = (l: Level) => {
    setLevel(l);
    setSelected(null);
  };

  // Click a "▸" container → open its drill-in; single-member nodes do nothing.
  const openDetail = useCallback(
    (nodeId: string) => {
      if (!model) return;
      const g = model.groups.find((x) => x.id === nodeId);
      if (!g || g.members.length <= 1) return;
      setSelected(g.id);
    },
    [model],
  );

  const arch = useMemo(() => {
    if (!model) return null;
    return level === "context" ? contextArchitecture(model) : containerArchitecture(model);
  }, [model, level]);

  const detail = useMemo(() => {
    if (!model || !selected) return null;
    return buildDetail(model, data?.nodes ?? [], data?.edges ?? [], selected);
  }, [model, data, selected]);

  // Close the modal on Escape.
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  const relCount = arch?.edges.length ?? 0;

  return (
    <div className="wrap">
      <section className="panel">
        <p className="meta" style={{ marginTop: 0 }}>
          The <strong>C4 visualizer</strong> lifts your <code>architecture.md</code> into C4 zoom
          levels: fan-out collapses (many tables → one <em>Database</em>), external systems separate
          out, and the model is scored for <em>modularity</em>. Read-only — nothing is written.{" "}
          <strong>Click a container marked “▸”</strong> to open it — its members appear grouped in a
          focused view with their internal links and who reads/writes them.
        </p>
        <div className="cf-form-actions">
          <button className="primary" onClick={generate} disabled={busy}>
            {busy ? "Generating…" : "Generate C4 Diagram"}
          </button>
        </div>
      </section>

      {error && <div className="error">{error}</div>}

      {data && !model && (
        <section className="panel">
          <p className="meta" style={{ marginTop: 0 }}>
            No <code>```stoa</code> block found
            {data.blueprintPath ? ` in ${data.blueprintPath}` : " (no architecture.md)"}. The C4
            view needs an <code>architecture.md</code> with a stoa block — generate one on the
            Blueprint tab or with the Claude skill.
          </p>
        </section>
      )}

      {model && arch && (
        <>
          <section className="cf-status">
            <div className="cf-status-head">
              <div className="cf-status-id">
                <span className="cf-dot live" />
                <span>
                  C4 model — <strong>{data?.nodeCount}</strong> nodes →{" "}
                  <strong>{model.groups.length}</strong> containers
                </span>
              </div>
              <div className="cf-status-actions">
                <button onClick={() => switchLevel("context")} disabled={level === "context"}>
                  System Context (L1)
                </button>
                <button onClick={() => switchLevel("container")} disabled={level === "container"}>
                  Containers (L2)
                </button>
              </div>
            </div>

            <div className="cf-counts">
              <div className="cf-count">
                <span className="cf-count-n">{arch.nodes.length}</span>
                <span className="cf-count-label">
                  {level === "container" ? "Containers" : "Nodes"}
                </span>
              </div>
              <div className="cf-count">
                <span className="cf-count-n">{relCount}</span>
                <span className="cf-count-label">Relationships</span>
              </div>
              <div className="cf-count">
                <span className="cf-count-n">{model.modularity.toFixed(2)}</span>
                <span className="cf-count-label">Modularity</span>
              </div>
              <span className="cf-updated meta">
                {model.modularity < 0.1
                  ? "low modularity — hub-and-spoke, not strongly modular"
                  : "groups into cohesive modules"}
              </span>
            </div>
          </section>

          <div className="canvas">
            <ArchitectureGraph
              data={arch}
              onSelect={level === "container" ? openDetail : undefined}
            />
          </div>
        </>
      )}

      {detail && (
        <div className="c4-modal-backdrop" onClick={() => setSelected(null)}>
          <div
            className="c4-modal"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="c4-modal-head">
              <div>
                <strong>{detail.group.label}</strong>
                <span className="c4-modal-sub"> — {detail.subtitle}</span>
              </div>
              <button
                className="c4-modal-close"
                onClick={() => setSelected(null)}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <div className="c4-modal-graph">
              <ArchitectureGraph data={detail.subArch} height={360} />
            </div>

            <div className="c4-modal-conns">
              {detail.inbound.length > 0 && (
                <div className="c4-conn-row">
                  <span className="c4-conn-label">Written / read by</span>
                  {detail.inbound.map((c) => (
                    <span key={`in-${c.label}`} className="c4-conn-chip">
                      ← {c.label}
                      {c.count > 1 && <em className="c4-conn-count"> ×{c.count}</em>}
                    </span>
                  ))}
                </div>
              )}
              {detail.outbound.length > 0 && (
                <div className="c4-conn-row">
                  <span className="c4-conn-label">Calls out to</span>
                  {detail.outbound.map((c) => (
                    <span key={`out-${c.label}`} className="c4-conn-chip">
                      → {c.label}
                      {c.count > 1 && <em className="c4-conn-count"> ×{c.count}</em>}
                    </span>
                  ))}
                </div>
              )}
              {detail.internalCount > 0 && (
                <div className="c4-conn-row">
                  <span className="c4-conn-label">Internal links</span>
                  <span className="c4-conn-chip">
                    {detail.internalCount} foreign-key link{detail.internalCount === 1 ? "" : "s"}
                  </span>
                </div>
              )}
              {detail.inbound.length === 0 &&
                detail.outbound.length === 0 &&
                detail.internalCount === 0 && (
                  <div className="c4-conn-row">
                    <span className="meta">No connections recorded for this container.</span>
                  </div>
                )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
