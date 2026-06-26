// The contract between the Python scanner and the web visualizer.
// Keep this in sync with scanner/scanner.py.

export type Tier =
  // Application architecture tiers (emitted by the Python scanner)
  | "client"
  | "function"
  | "service"
  | "database"
  // Cloudflare resource tiers (emitted by the Cloudflare view)
  | "worker"
  | "queue"
  | "storage"
  // Supabase resource tiers (emitted by the Supabase view)
  | "table"
  | "rpc"
  | "edge_function"
  | "sb_storage"
  | "auth";

/** Verification status, used by the Blueprint view to "light up" nodes. */
export type NodeStatus = "verified" | "drift" | "unknown";

export interface ArchNode {
  id: string;
  label: string;
  tier: Tier;
  tech: string;
  column: number;
  meta: Record<string, unknown>;
  /** Optional verification state — only set by the Blueprint view. */
  status?: NodeStatus;
}

/** Edge verification state, used by the Blueprint view to color flows. */
export type EdgeStatus = "confirmed" | "drift" | "unplanned" | "unresolved";

export interface ArchEdge {
  from: string;
  to: string;
  label: string;
  kind: "http" | "query" | "invoke" | string;
  /** Optional verification state — only set by the Blueprint view. */
  status?: EdgeStatus;
}

export interface Architecture {
  app: string;
  scannedAt: string;
  nodes: ArchNode[];
  edges: ArchEdge[];
}
