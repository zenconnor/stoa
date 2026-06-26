// Cloudflare view data contracts. Shared between server (client.ts / routes)
// and the browser. The API token itself is NEVER included in anything sent to
// the client.

export interface CfAccount {
  id: string;
  name: string;
}

export interface CfConnection {
  connected: boolean;
  /** Where the credentials came from. */
  source: "session" | "env" | null;
  account: CfAccount | null;
  /** Present when a token is valid but maps to several accounts and the user
   *  still needs to pick one. */
  accounts?: CfAccount[];
}

/** A single binding declared on a Worker (KV, R2, queue, service, secret, …). */
export interface CfBinding {
  type: string; // e.g. "kv_namespace", "r2_bucket", "queue", "service"
  name: string; // the variable name the Worker code uses
  target?: string; // human label of what it points to (bucket/queue/namespace)
}

export interface CfWorker {
  name: string;
  modifiedOn?: string;
  usageModel?: string;
  compatibilityDate?: string;
  /** workers.dev URL, if the script is exposed there. */
  url?: string | null;
  bindings?: CfBinding[];
  /** Set if the per-worker detail lookup failed (e.g. token missing a perm). */
  detailError?: string;
}

export interface CfQueueRef {
  /** Worker script bound as a producer/consumer, if any. */
  script?: string;
}

export interface CfQueueSettings {
  deliveryDelaySeconds?: number;
  messageRetentionSeconds?: number;
  maxBatchSize?: number;
  maxBatchTimeoutSeconds?: number;
  maxRetries?: number;
  deadLetterQueue?: string;
  maxConcurrency?: number;
}

export interface CfQueue {
  id: string;
  name: string;
  producers: CfQueueRef[];
  consumers: CfQueueRef[];
  producerCount: number;
  consumerCount: number;
  settings?: CfQueueSettings;
  /** Live backlog from GraphQL analytics (null if unavailable). */
  backlogMessages?: number | null;
  backlogBytes?: number | null;
}

export interface CfBucket {
  name: string;
  createdOn?: string;
}

export interface CfResources {
  workers: CfWorker[];
  queues: CfQueue[];
  buckets: CfBucket[];
  /** Best-effort, per-resource problems (e.g. token missing a permission). */
  warnings: string[];
  fetchedAt: string;
}
