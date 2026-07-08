// Edge verification — compares the declared flows in architecture.md against
// detected code flows (the code-flow engine) + synced provider bindings, and
// assigns each edge a status. See docs/code-flow-engine.md.

import type { EdgeStatus } from "../types";
import type { CodeFlowResult, DetectedEdge } from "../codeflow/types";
import type { IntendedArchitecture, Issue } from "./types";

// Map a declared node type to the target-type used by detected edges.
function targetType(declaredType: string): string {
  if (declaredType === "bucket") return "sb_storage";
  return declaredType;
}

export interface EdgeVerification {
  /** key `${from}->${to}` -> status */
  statusByKey: Map<string, EdgeStatus>;
  issues: Issue[];
  summary: { confirmed: number; drift: number; unplanned: number; unresolved: number };
}

const lower = (s: string) => s.toLowerCase();
const arr = (x: unknown): any[] => (Array.isArray(x) ? x : []);

export function verifyEdges(
  intended: IntendedArchitecture,
  cfJson: any | null,
  sbJson: any | null,
  code: CodeFlowResult | null,
): EdgeVerification {
  const nodeById = new Map(intended.nodes.map((n) => [n.id, n]));
  const statusByKey = new Map<string, EdgeStatus>();
  const issues: Issue[] = [];
  const summary = { confirmed: 0, drift: 0, unplanned: 0, unresolved: 0 };

  const detected = code?.detected ?? [];
  const ranSupabase = code?.detectorsRun.includes("supabase-js-data-access") ?? false;

  // Synced binding lookups (export-JSON shape).
  const queues = arr(cfJson?.queues);
  const cfWorkers = arr(cfJson?.workers);
  const fks = arr(sbJson?.foreignKeys);

  const matchDetected = (toType: string, toId: string) =>
    detected.some(
      (d: DetectedEdge) =>
        d.resolved && d.toType === toType && (toType === "auth" || lower(d.toId) === lower(toId)),
    );

  for (const e of intended.edges) {
    const from = nodeById.get(e.from);
    const to = nodeById.get(e.to);
    if (!from || !to) continue;
    const key = `${e.from}->${e.to}`;
    const tt = targetType(to.type);

    let status: EdgeStatus | undefined;

    // --- code-detected flows: frontend -> {table|rpc|sb_storage|auth|worker} ---
    if (from.type === "frontend" && ["table", "rpc", "sb_storage", "auth"].includes(tt)) {
      if (matchDetected(tt, to.id)) status = "confirmed";
      else if (ranSupabase) status = "drift";
      else status = "unresolved";
    } else if (from.type === "frontend" && tt === "worker") {
      // Worker URL resolution is medium/low confidence — confirm on match,
      // otherwise stay unresolved (never a false drift).
      status = matchDetected("worker", to.id) ? "confirmed" : "unresolved";
    }
    // --- synced provider bindings (no code needed) ---
    else if (from.type === "worker" && to.type === "queue") {
      const q = queues.find((x) => lower(x.name) === lower(to.id));
      if (q)
        status = arr(q.producerWorkers).map(lower).includes(lower(from.id)) ? "confirmed" : "drift";
      else status = cfJson ? "drift" : "unresolved";
    } else if (from.type === "queue" && to.type === "worker") {
      const q = queues.find((x) => lower(x.name) === lower(from.id));
      if (q)
        status = arr(q.consumerWorkers).map(lower).includes(lower(to.id)) ? "confirmed" : "drift";
      else status = cfJson ? "drift" : "unresolved";
    } else if (from.type === "worker" && to.type === "storage") {
      const w = cfWorkers.find((x) => lower(x.name) === lower(from.id));
      const bound =
        w &&
        arr(w.bindings).some(
          (b) => b.type === "r2_bucket" && lower(b.target ?? b.name ?? "") === lower(to.id),
        );
      status = bound ? "confirmed" : cfJson ? "drift" : "unresolved";
    } else if (from.type === "table" && to.type === "table") {
      const has = fks.some(
        (f) => lower(f.fromTable) === lower(from.id) && lower(f.toTable) === lower(to.id),
      );
      status = has ? "confirmed" : sbJson ? "drift" : "unresolved";
    }

    if (!status) continue; // no detector for this edge type — leave neutral
    statusByKey.set(key, status);
    summary[status]++;
    if (status === "drift") {
      issues.push({
        severity: "drift",
        message: `Declared flow ${e.from} → ${e.to} isn't backed by the code or the synced bindings.`,
      });
    }
  }

  // --- unplanned: resolved code flows with no matching declared edge ---
  for (const d of detected) {
    if (!d.resolved) continue;
    const declared = intended.edges.some((e) => {
      const from = nodeById.get(e.from);
      const to = nodeById.get(e.to);
      return (
        from?.type === "frontend" &&
        to != null &&
        targetType(to.type) === d.toType &&
        (d.toType === "auth" || lower(to.id) === lower(d.toId))
      );
    });
    if (!declared) {
      summary.unplanned++;
      const label = d.toType === "auth" ? "Supabase auth" : `${d.toType} "${d.toId}"`;
      issues.push({
        severity: "unplanned",
        message: `Code uses ${label} (${d.via}) but no flow to it is declared in architecture.md.`,
      });
    }
  }

  return { statusByKey, issues, summary };
}
