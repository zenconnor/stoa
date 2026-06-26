// Blueprint = the intended cross-stack architecture declared in architecture.md,
// verified against the real code scan + Cloudflare + Supabase resource files.

import type { Architecture } from "../types";

export interface IntendedNode {
  id: string; // unique id used in the DSL (usually the resource name)
  type: string; // frontend | worker | queue | table | rpc | edge_function | bucket | storage | auth | service | function
  label: string;
}

export interface IntendedEdge {
  from: string;
  to: string;
}

export interface IntendedArchitecture {
  nodes: IntendedNode[];
  edges: IntendedEdge[];
}

export interface Issue {
  severity: "drift" | "unplanned";
  message: string;
  /** node id (for drift) */
  node?: string;
}

export interface BlueprintResult {
  /** The intended graph, with a verification status stamped on each node + edge. */
  architecture: Architecture;
  issues: Issue[];
  summary: { verified: number; drift: number; unknown: number };
  /** Edge (flow) verification tallies. */
  edgeSummary?: { confirmed: number; drift: number; unplanned: number; unresolved: number };
  /** Which verification sources were available. */
  sources: { code: boolean; cloudflare: boolean; supabase: boolean };
  hasBlueprint: boolean;
  /** An architecture.md file exists (at the root or docs/), regardless of contents. */
  blueprintFileExists?: boolean;
  /** That file contains a fenced ```stoa block (the verifiable design). */
  hasStoaBlock?: boolean;
  /** Where the file was found, relative to the target repo (for GUI messaging). */
  blueprintPath?: string;
  verifiedAt: string;
  sample: boolean;
}
