// Server-only Supabase client.
//
// Talks to the Supabase Management API (https://api.supabase.com/v1) using a
// Personal Access Token — the same credential the `supabase` CLI uses after
// `supabase login`.
//
// Credentials resolve in this order:
//   1. A local session file written by the connect GUI (gitignored).
//   2. SUPABASE_ACCESS_TOKEN environment variable.
//   3. ~/.supabase/access-token  (where `supabase login` stores the PAT).
//
// The PAT and the service_role key are kept server-side. The service_role key
// is fetched on demand only (never persisted, never written to exports).

import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

import { sessionPath, stateDir, targetDir } from "../paths";
import type {
  SbAuth,
  SbBucket,
  SbColumn,
  SbEdgeFunction,
  SbForeignKey,
  SbFunction,
  SbProject,
  SbResources,
  SbTable,
} from "./types";

const API = "https://api.supabase.com/v1";
const SESSION_FILE = sessionPath("sb-session.json");

interface Session {
  token: string;
  projectRef?: string;
  projectName?: string;
  url?: string;
  anonKey?: string;
}

interface Credentials extends Session {
  source: "session" | "env" | "cli";
}

export class SbError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

// ---- Credential resolution ------------------------------------------------

export async function loadSession(): Promise<Session | null> {
  try {
    return JSON.parse(await fs.readFile(SESSION_FILE, "utf-8")) as Session;
  } catch {
    return null;
  }
}

export async function saveSession(session: Session): Promise<void> {
  await fs.mkdir(stateDir(), { recursive: true });
  await fs.writeFile(SESSION_FILE, JSON.stringify(session, null, 2), { mode: 0o600 });
}

export async function clearSession(): Promise<void> {
  await fs.rm(SESSION_FILE, { force: true });
}

/** PAT stored by the Supabase CLI after `supabase login`. */
async function cliToken(): Promise<string | null> {
  try {
    const raw = await fs.readFile(path.join(os.homedir(), ".supabase", "access-token"), "utf-8");
    return raw.trim() || null;
  } catch {
    return null;
  }
}

/** Project ref written by `supabase link` in the target repo. */
async function linkedProjectRef(): Promise<string | null> {
  try {
    const raw = await fs.readFile(
      path.join(targetDir(), "supabase", ".temp", "project-ref"),
      "utf-8",
    );
    return raw.trim() || null;
  } catch {
    return null;
  }
}

export async function getCredentials(): Promise<Credentials | null> {
  const session = await loadSession();
  if (session?.token) return { ...session, source: "session" };

  const envToken = process.env.SUPABASE_ACCESS_TOKEN;
  if (envToken) {
    return {
      token: envToken,
      projectRef: process.env.SUPABASE_PROJECT_REF ?? (await linkedProjectRef()) ?? undefined,
      source: "env",
    };
  }

  const fromCli = await cliToken();
  if (fromCli) {
    return { token: fromCli, projectRef: (await linkedProjectRef()) ?? undefined, source: "cli" };
  }
  return null;
}

// ---- Low-level fetch ------------------------------------------------------

async function sbFetch<T>(token: string, pathname: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${pathname}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const msg =
      (body && (body.message || body.error || body.msg)) || `Supabase API error (${res.status})`;
    throw new SbError(typeof msg === "string" ? msg : JSON.stringify(msg), res.status);
  }
  return body as T;
}

// ---- Projects + keys ------------------------------------------------------

export async function listProjects(token: string): Promise<SbProject[]> {
  const result = await sbFetch<
    { id: string; ref?: string; name: string; region?: string; organization_id?: string }[]
  >(token, "/projects");
  return result.map((p) => ({
    ref: p.ref ?? p.id,
    name: p.name,
    region: p.region,
    organizationId: p.organization_id,
  }));
}

export async function getApiKeys(
  token: string,
  ref: string,
): Promise<{ anon?: string; serviceRole?: string }> {
  const keys = await sbFetch<{ name: string; api_key: string }[]>(
    token,
    `/projects/${ref}/api-keys`,
  );
  return {
    anon: keys.find((k) => k.name === "anon")?.api_key,
    serviceRole: keys.find((k) => k.name === "service_role")?.api_key,
  };
}

export function projectUrl(ref: string): string {
  return `https://${ref}.supabase.co`;
}

// ---- Database schema introspection ----------------------------------------

// Single round-trip: returns one row { schema: { tables, foreignKeys, functions } }
// for the `public` schema (the application schema app builders use).
const INTROSPECT_SQL = `
with cols as (
  select c.table_name, c.column_name, c.data_type, c.is_nullable,
    (c.column_name = any(coalesce(pk.cols, '{}'))) as is_pk
  from information_schema.columns c
  left join (
    select tc.table_name, array_agg(kcu.column_name) as cols
    from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu
      on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema
    where tc.constraint_type = 'PRIMARY KEY' and tc.table_schema = 'public'
    group by tc.table_name
  ) pk on pk.table_name = c.table_name
  where c.table_schema = 'public'
),
rls as (
  select cl.relname as table_name, cl.relrowsecurity as rls
  from pg_class cl join pg_namespace n on n.oid = cl.relnamespace
  where n.nspname = 'public' and cl.relkind = 'r'
),
fks as (
  select tc.table_name as from_table, kcu.column_name as from_col,
    ccu.table_name as to_table, ccu.column_name as to_col
  from information_schema.table_constraints tc
  join information_schema.key_column_usage kcu
    on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema
  join information_schema.constraint_column_usage ccu
    on ccu.constraint_name = tc.constraint_name and ccu.table_schema = tc.table_schema
  where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = 'public'
),
funcs as (
  select p.proname as name, pg_get_function_result(p.oid) as returns,
    pg_get_function_arguments(p.oid) as args
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind = 'f'
)
select json_build_object(
  'tables', coalesce((select json_agg(t) from (
      select c.table_name as name,
        coalesce((select rls from rls where rls.table_name = c.table_name), false) as rls,
        json_agg(json_build_object('name', c.column_name, 'type', c.data_type,
          'nullable', c.is_nullable = 'YES', 'pk', c.is_pk) order by c.column_name) as columns
      from cols c group by c.table_name
    ) t), '[]'::json),
  'foreignKeys', coalesce((select json_agg(json_build_object(
      'fromTable', from_table, 'fromColumn', from_col,
      'toTable', to_table, 'toColumn', to_col)) from fks), '[]'::json),
  'functions', coalesce((select json_agg(json_build_object(
      'name', name, 'returns', returns, 'args', args)) from funcs), '[]'::json)
) as schema;`;

interface IntrospectResult {
  tables: { name: string; rls: boolean; columns: SbColumn[] }[];
  foreignKeys: SbForeignKey[];
  functions: SbFunction[];
}

async function introspectSchema(token: string, ref: string): Promise<IntrospectResult> {
  const rows = await sbFetch<unknown>(token, `/projects/${ref}/database/query`, {
    method: "POST",
    body: JSON.stringify({ query: INTROSPECT_SQL }),
  });
  // The query endpoint returns an array of row objects: [{ schema: {...} }].
  const arr = Array.isArray(rows) ? rows : (rows as { result?: unknown[] })?.result;
  const first = (arr as { schema?: IntrospectResult }[] | undefined)?.[0];
  return first?.schema ?? { tables: [], foreignKeys: [], functions: [] };
}

// ---- Edge functions, storage, auth ----------------------------------------

async function listEdgeFunctions(token: string, ref: string): Promise<SbEdgeFunction[]> {
  const result = await sbFetch<{ slug: string; name: string; status?: string; version?: number }[]>(
    token,
    `/projects/${ref}/functions`,
  );
  return result.map((f) => ({
    slug: f.slug,
    name: f.name || f.slug,
    status: f.status,
    version: f.version,
    url: `${projectUrl(ref)}/functions/v1/${f.slug}`,
  }));
}

async function listBuckets(token: string, ref: string, serviceRole?: string): Promise<SbBucket[]> {
  // Prefer the Management API; fall back to the Storage REST API with the
  // service_role key if the management route isn't available.
  try {
    const result = await sbFetch<
      { id?: string; name: string; public?: boolean; created_at?: string }[]
    >(token, `/projects/${ref}/storage/buckets`);
    return result.map((b) => ({
      name: b.name ?? b.id ?? "",
      public: !!b.public,
      createdAt: b.created_at,
    }));
  } catch (mgmtErr) {
    if (!serviceRole) throw mgmtErr;
    const res = await fetch(`${projectUrl(ref)}/storage/v1/bucket`, {
      headers: { apikey: serviceRole, Authorization: `Bearer ${serviceRole}` },
      cache: "no-store",
    });
    if (!res.ok) throw new SbError(`Storage API error (${res.status})`, res.status);
    const buckets = (await res.json()) as { name: string; public?: boolean; created_at?: string }[];
    return buckets.map((b) => ({ name: b.name, public: !!b.public, createdAt: b.created_at }));
  }
}

async function getAuth(token: string, ref: string): Promise<SbAuth> {
  const cfg = await sbFetch<Record<string, unknown>>(token, `/projects/${ref}/config/auth`);
  const providers: string[] = [];
  if (cfg.external_email_enabled) providers.push("email");
  if (cfg.external_phone_enabled) providers.push("phone");
  if (cfg.external_anonymous_users_enabled) providers.push("anonymous");
  for (const key of Object.keys(cfg)) {
    const m = key.match(/^external_(\w+)_enabled$/);
    if (m && cfg[key] === true && !["email", "phone", "anonymous"].includes(m[1])) {
      providers.push(m[1]);
    }
  }
  return { providers };
}

// ---- Aggregate ------------------------------------------------------------

export async function getServiceRoleKey(token: string, ref: string): Promise<string | undefined> {
  const { serviceRole } = await getApiKeys(token, ref);
  return serviceRole;
}

export async function getResources(
  token: string,
  ref: string,
  serviceRole?: string,
): Promise<SbResources> {
  const warnings: string[] = [];

  const schema = await introspectSchema(token, ref).catch((err) => {
    warnings.push(`Schema: ${err instanceof SbError ? err.message : String(err)}`);
    return { tables: [], foreignKeys: [], functions: [] } as IntrospectResult;
  });

  const settle = async <T>(label: string, fn: () => Promise<T[]>): Promise<T[]> => {
    try {
      return await fn();
    } catch (err) {
      warnings.push(`${label}: ${err instanceof SbError ? err.message : String(err)}`);
      return [];
    }
  };

  const [edgeFunctions, buckets] = await Promise.all([
    settle("Edge Functions", () => listEdgeFunctions(token, ref)),
    settle("Storage", () => listBuckets(token, ref, serviceRole)),
  ]);

  let auth: SbAuth | null = null;
  try {
    auth = await getAuth(token, ref);
  } catch (err) {
    warnings.push(`Auth: ${err instanceof SbError ? err.message : String(err)}`);
  }

  return {
    tables: schema.tables.map(
      (t): SbTable => ({
        name: t.name,
        schema: "public",
        rls: t.rls,
        columns: t.columns,
      }),
    ),
    foreignKeys: schema.foreignKeys,
    functions: schema.functions,
    edgeFunctions,
    buckets,
    auth,
    warnings,
    fetchedAt: new Date().toISOString(),
  };
}
