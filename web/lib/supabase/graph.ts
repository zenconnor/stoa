// Map a Supabase project's resources into the generic Architecture graph shape
// so the existing schematic <ArchitectureGraph> can render them unchanged.

import type { Architecture, ArchEdge, ArchNode } from "../types";
import type { SbResources } from "./types";

export function resourcesToArchitecture(res: SbResources, projectName: string): Architecture {
  const nodes: ArchNode[] = [];
  const edges: ArchEdge[] = [];

  const tableNames = new Set(res.tables.map((t) => t.name));

  // Tables
  for (const t of res.tables) {
    nodes.push({
      id: `table:${t.name}`,
      label: t.name,
      tier: "table",
      tech: `${t.columns.length} col${t.columns.length === 1 ? "" : "s"}${t.rls ? " · RLS" : ""}`,
      column: 0,
      meta: {},
    });
  }

  // Foreign-key edges (table -> referenced table)
  for (const fk of res.foreignKeys) {
    if (tableNames.has(fk.fromTable) && tableNames.has(fk.toTable)) {
      edges.push({
        from: `table:${fk.fromTable}`,
        to: `table:${fk.toTable}`,
        label: fk.fromColumn,
        kind: "fk",
      });
    }
  }

  // Database functions (RPC)
  for (const f of res.functions) {
    nodes.push({
      id: `rpc:${f.name}`,
      label: f.name,
      tier: "rpc",
      tech: "rpc()",
      column: 1,
      meta: {},
    });
  }

  // Edge functions
  for (const ef of res.edgeFunctions) {
    nodes.push({
      id: `fn:${ef.slug}`,
      label: ef.name,
      tier: "edge_function",
      tech: "Edge Function",
      column: 2,
      meta: {},
    });
  }

  // Storage buckets
  for (const b of res.buckets) {
    nodes.push({
      id: `bucket:${b.name}`,
      label: b.name,
      tier: "sb_storage",
      tech: b.public ? "Bucket · public" : "Bucket · private",
      column: 3,
      meta: {},
    });
  }

  // Auth (single node)
  if (res.auth) {
    nodes.push({
      id: "auth",
      label: "Auth",
      tier: "auth",
      tech: `${res.auth.providers.length} provider${res.auth.providers.length === 1 ? "" : "s"}`,
      column: 4,
      meta: {},
    });
  }

  return {
    app: projectName || "Supabase",
    scannedAt: res.fetchedAt,
    nodes,
    edges,
  };
}
