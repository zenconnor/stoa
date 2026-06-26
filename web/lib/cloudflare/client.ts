// Server-only Cloudflare client.
//
// Talks to the Cloudflare REST API using an API token — the same credential
// `wrangler` uses non-interactively via CLOUDFLARE_API_TOKEN. We deliberately
// avoid the browser-based `wrangler login` OAuth flow because it can't run
// headless inside the dev container.
//
// Credentials resolve in this order:
//   1. A local session file written by the connect GUI (gitignored).
//   2. CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID environment variables.
//
// The token is kept server-side and is never returned to the browser.

import { promises as fs } from "node:fs";
import path from "node:path";

import { sessionPath, stateDir } from "../paths";
import type { CfAccount, CfBucket, CfQueue, CfResources, CfWorker } from "./types";

const API = "https://api.cloudflare.com/client/v4";

// Plain text, kept out of the target repo (in the user config dir in CLI mode).
// Disposable via "Disconnect".
const SESSION_FILE = sessionPath("cf-session.json");

interface Session {
  token: string;
  accountId?: string;
  accountName?: string;
}

interface Credentials {
  token: string;
  accountId?: string;
  accountName?: string;
  source: "session" | "env";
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

export async function getCredentials(): Promise<Credentials | null> {
  const session = await loadSession();
  if (session?.token) {
    return { ...session, source: "session" };
  }
  const envToken = process.env.CLOUDFLARE_API_TOKEN;
  if (envToken) {
    return {
      token: envToken,
      accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
      source: "env",
    };
  }
  return null;
}

// ---- Low-level fetch ------------------------------------------------------

export class CfError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function cfFetch<T>(token: string, pathname: string): Promise<T> {
  const res = await fetch(`${API}${pathname}`, {
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    result?: T;
    errors?: { message: string }[];
  };
  if (!res.ok || body.success === false) {
    const msg = body.errors?.[0]?.message || `Cloudflare API error (${res.status})`;
    throw new CfError(msg, res.status);
  }
  return body.result as T;
}

/** POST a GraphQL Analytics query. Returns the `data` payload or throws. */
async function cfGraphQL<T>(
  token: string,
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  const res = await fetch(`${API}/graphql`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({ query, variables }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    data?: T;
    errors?: { message: string }[];
  };
  if (!res.ok || body.errors?.length) {
    throw new CfError(body.errors?.[0]?.message || `GraphQL error (${res.status})`, res.status);
  }
  return body.data as T;
}

// ---- Token + account ------------------------------------------------------

/** Confirm the token is active. Throws CfError if not. */
export async function verifyToken(token: string): Promise<void> {
  const result = await cfFetch<{ status: string }>(token, "/user/tokens/verify");
  if (result.status !== "active") {
    throw new CfError(`Token status is "${result.status}"`, 401);
  }
}

export async function listAccounts(token: string): Promise<CfAccount[]> {
  const result = await cfFetch<{ id: string; name: string }[]>(token, "/accounts");
  return result.map((a) => ({ id: a.id, name: a.name }));
}

// ---- Resource listing (best-effort) ---------------------------------------

// Limit how many workers we deep-enrich per refresh, to bound API calls.
const WORKER_DETAIL_CAP = 30;

/** Derive a human label for what a binding points at, across binding types. */
function bindingTarget(b: Record<string, unknown>): string | undefined {
  const pick = (...keys: string[]) => {
    for (const k of keys) {
      const v = b[k];
      if (typeof v === "string" && v) return v;
    }
    return undefined;
  };
  return pick(
    "bucket_name", // r2_bucket
    "queue_name", // queue
    "namespace_id", // kv_namespace
    "service", // service binding
    "class_name", // durable_object_namespace
    "database_id", // d1
    "id",
    "dataset", // analytics_engine
  );
}

async function listWorkers(token: string, accountId: string): Promise<CfWorker[]> {
  const result = await cfFetch<
    { id: string; modified_on?: string; usage_model?: string }[]
  >(token, `/accounts/${accountId}/workers/scripts`);
  return result.map((w) => ({
    name: w.id,
    modifiedOn: w.modified_on,
    usageModel: w.usage_model,
  }));
}

/** Account-level workers.dev subdomain (e.g. "my-team"). Best-effort. */
async function getAccountSubdomain(token: string, accountId: string): Promise<string | null> {
  try {
    const r = await cfFetch<{ subdomain?: string }>(
      token,
      `/accounts/${accountId}/workers/subdomain`,
    );
    return r.subdomain ?? null;
  } catch {
    return null;
  }
}

/** Enrich one worker with its bindings, compatibility date and workers.dev URL. */
async function enrichWorker(
  token: string,
  accountId: string,
  worker: CfWorker,
  subdomain: string | null,
): Promise<CfWorker> {
  try {
    const [settings, sub] = await Promise.all([
      cfFetch<{
        bindings?: Record<string, unknown>[];
        compatibility_date?: string;
        usage_model?: string;
      }>(token, `/accounts/${accountId}/workers/scripts/${worker.name}/settings`),
      cfFetch<{ enabled?: boolean }>(
        token,
        `/accounts/${accountId}/workers/scripts/${worker.name}/subdomain`,
      ).catch(() => ({ enabled: false })),
    ]);

    const bindings = (settings.bindings ?? []).map((b) => ({
      type: String(b.type ?? "unknown"),
      name: String(b.name ?? ""),
      target: bindingTarget(b),
    }));

    const url =
      sub.enabled && subdomain ? `https://${worker.name}.${subdomain}.workers.dev` : null;

    return {
      ...worker,
      compatibilityDate: settings.compatibility_date,
      usageModel: settings.usage_model ?? worker.usageModel,
      bindings,
      url,
    };
  } catch (err) {
    return { ...worker, detailError: err instanceof CfError ? err.message : String(err) };
  }
}

async function listQueues(token: string, accountId: string): Promise<CfQueue[]> {
  const result = await cfFetch<
    {
      queue_id: string;
      queue_name: string;
      producers?: { script?: string }[];
      consumers?: {
        script?: string;
        settings?: {
          batch_size?: number;
          max_wait_time_ms?: number;
          max_retries?: number;
          dead_letter_queue?: string;
          max_concurrency?: number;
        };
      }[];
      producers_total_count?: number;
      consumers_total_count?: number;
      settings?: { delivery_delay?: number; message_retention_period?: number };
    }[]
  >(token, `/accounts/${accountId}/queues`);
  return result.map((q) => {
    const producers = (q.producers ?? []).map((p) => ({ script: p.script }));
    const consumers = (q.consumers ?? []).map((c) => ({ script: c.script }));
    const cs = q.consumers?.[0]?.settings;
    return {
      id: q.queue_id,
      name: q.queue_name,
      producers,
      consumers,
      producerCount: q.producers_total_count ?? producers.length,
      consumerCount: q.consumers_total_count ?? consumers.length,
      settings: {
        deliveryDelaySeconds: q.settings?.delivery_delay,
        messageRetentionSeconds: q.settings?.message_retention_period,
        maxBatchSize: cs?.batch_size,
        maxBatchTimeoutSeconds:
          cs?.max_wait_time_ms != null ? cs.max_wait_time_ms / 1000 : undefined,
        maxRetries: cs?.max_retries,
        deadLetterQueue: cs?.dead_letter_queue,
        maxConcurrency: cs?.max_concurrency,
      },
    };
  });
}

/** Live backlog per queue via the GraphQL Analytics API. Best-effort: returns an
 *  empty map (and the caller records a warning) if the token lacks analytics. */
async function getQueueBacklog(
  token: string,
  accountId: string,
): Promise<Map<string, { messages: number; bytes: number }>> {
  const query = `
    query Backlog($account: string!, $start: Time!, $end: Time!) {
      viewer {
        accounts(filter: { accountTag: $account }) {
          queuesBacklogAdaptiveGroups(
            limit: 10000
            filter: { datetime_geq: $start, datetime_leq: $end }
          ) {
            avg { messages bytes }
            dimensions { queueID }
          }
        }
      }
    }`;
  const end = new Date();
  const start = new Date(end.getTime() - 15 * 60 * 1000); // last 15 min
  const data = await cfGraphQL<{
    viewer?: {
      accounts?: {
        queuesBacklogAdaptiveGroups?: {
          avg?: { messages?: number; bytes?: number };
          dimensions?: { queueID?: string };
        }[];
      }[];
    };
  }>(token, query, {
    account: accountId,
    start: start.toISOString(),
    end: end.toISOString(),
  });

  const groups = data.viewer?.accounts?.[0]?.queuesBacklogAdaptiveGroups ?? [];
  const map = new Map<string, { messages: number; bytes: number }>();
  for (const g of groups) {
    const id = g.dimensions?.queueID;
    if (id) {
      map.set(id, {
        messages: Math.round(g.avg?.messages ?? 0),
        bytes: Math.round(g.avg?.bytes ?? 0),
      });
    }
  }
  return map;
}

async function listBuckets(token: string, accountId: string): Promise<CfBucket[]> {
  const result = await cfFetch<{ buckets?: { name: string; creation_date?: string }[] }>(
    token,
    `/accounts/${accountId}/r2/buckets`,
  );
  return (result.buckets ?? []).map((b) => ({ name: b.name, createdOn: b.creation_date }));
}

/** Fetch workers, queues and buckets. Each is best-effort: if the token lacks a
 *  permission, that resource is skipped and a warning is recorded instead of
 *  failing the whole request. */
export async function getResources(token: string, accountId: string): Promise<CfResources> {
  const warnings: string[] = [];

  const settle = async <T>(label: string, fn: () => Promise<T[]>): Promise<T[]> => {
    try {
      return await fn();
    } catch (err) {
      const msg = err instanceof CfError ? err.message : String(err);
      warnings.push(`${label}: ${msg}`);
      return [];
    }
  };

  const [workersBasic, queues, buckets] = await Promise.all([
    settle("Workers", () => listWorkers(token, accountId)),
    settle("Queues", () => listQueues(token, accountId)),
    settle("Storage (R2)", () => listBuckets(token, accountId)),
  ]);

  // Enrich workers with bindings + URLs (parallel, capped).
  let workers = workersBasic;
  if (workersBasic.length > 0) {
    const subdomain = await getAccountSubdomain(token, accountId);
    const toEnrich = workersBasic.slice(0, WORKER_DETAIL_CAP);
    if (workersBasic.length > WORKER_DETAIL_CAP) {
      warnings.push(
        `Detail shown for the first ${WORKER_DETAIL_CAP} of ${workersBasic.length} workers.`,
      );
    }
    const enriched = await Promise.all(
      toEnrich.map((w) => enrichWorker(token, accountId, w, subdomain)),
    );
    workers = [...enriched, ...workersBasic.slice(WORKER_DETAIL_CAP)];
  }

  // Attach live backlog to queues (best-effort — needs Account Analytics:Read).
  if (queues.length > 0) {
    try {
      const backlog = await getQueueBacklog(token, accountId);
      for (const q of queues) {
        const b = backlog.get(q.id);
        q.backlogMessages = b ? b.messages : null;
        q.backlogBytes = b ? b.bytes : null;
      }
    } catch (err) {
      warnings.push(
        `Backlog: ${err instanceof CfError ? err.message : String(err)} (needs Account Analytics:Read)`,
      );
    }
  }

  return {
    workers,
    queues,
    buckets,
    warnings,
    fetchedAt: new Date().toISOString(),
  };
}
