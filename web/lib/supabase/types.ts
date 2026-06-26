// Supabase view data contracts. Shared between server (client.ts / routes) and
// the browser. The Personal Access Token and the service_role key are NEVER
// included in anything written to disk; the service_role key is surfaced to the
// browser only on explicit request.

export interface SbProject {
  ref: string; // project ref (the <ref> in https://<ref>.supabase.co)
  name: string;
  region?: string;
  organizationId?: string;
}

export interface SbConnection {
  connected: boolean;
  source: "session" | "env" | "cli" | null;
  project: SbProject | null;
  /** URL + anon key are safe to expose; service_role is omitted here. */
  url?: string;
  anonKey?: string;
  /** Present when the token maps to several projects and none is chosen yet. */
  projects?: SbProject[];
}

export interface SbColumn {
  name: string;
  type: string;
  nullable: boolean;
  pk: boolean;
}

export interface SbTable {
  name: string;
  schema: string;
  rls: boolean;
  columns: SbColumn[];
}

export interface SbForeignKey {
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
}

export interface SbFunction {
  /** Database function (callable via supabase.rpc()). */
  name: string;
  returns?: string;
  args?: string;
}

export interface SbEdgeFunction {
  slug: string;
  name: string;
  status?: string;
  version?: number;
  url: string;
}

export interface SbBucket {
  name: string;
  public: boolean;
  createdAt?: string;
}

export interface SbAuth {
  providers: string[];
}

export interface SbResources {
  tables: SbTable[];
  foreignKeys: SbForeignKey[];
  functions: SbFunction[];
  edgeFunctions: SbEdgeFunction[];
  buckets: SbBucket[];
  auth: SbAuth | null;
  warnings: string[];
  fetchedAt: string;
}
