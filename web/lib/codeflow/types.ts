// Code-flow detection engine — types. See docs/code-flow-engine.md.

export interface DetectedEdge {
  /** Origin node type (v1: always "frontend" — the scanned repo is the app). */
  fromType: string;
  /** Target node type: table | rpc | sb_storage | auth | worker. */
  toType: string;
  /** Target id (table/rpc/bucket/worker name; "" for auth). */
  toId: string;
  confidence: "high" | "medium" | "low";
  /** Whether we pinned the exact target (false = detected but unresolved). */
  resolved: boolean;
  /** Human-readable evidence, e.g. `supabase.from('fraud_reports')`. */
  via: string;
  file?: string;
}

export interface StoaConfig {
  stack?: string[];
  conventions?: {
    /** How the worker base URL is referenced + which env var holds it. */
    workerBaseUrl?: { from?: string; env?: string };
  };
}

export interface CodeFlowResult {
  detected: DetectedEdge[];
  stack: string[];
  detectorsRun: string[];
  filesScanned: number;
  warnings: string[];
}
