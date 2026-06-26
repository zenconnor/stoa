// Notional Cloudflare resources, used by the "Load sample data" button so the
// live-block diagram is demonstrable without real credentials. Mirrors the
// shape the REST API returns.

import type { CfResources } from "./types";

export function sampleResources(): CfResources {
  return {
    workers: [
      {
        name: "api-gateway",
        usageModel: "bundled",
        compatibilityDate: "2026-05-01",
        url: "https://api-gateway.sample-team.workers.dev",
        bindings: [
          { type: "queue", name: "IMAGE_JOBS", target: "image-jobs" },
          { type: "queue", name: "NOTIFICATIONS", target: "notifications" },
          { type: "r2_bucket", name: "UPLOADS", target: "uploads" },
        ],
      },
      {
        name: "image-resizer",
        usageModel: "bundled",
        compatibilityDate: "2026-05-01",
        url: null,
        bindings: [
          { type: "r2_bucket", name: "THUMBNAILS", target: "thumbnails" },
          { type: "queue", name: "NOTIFICATIONS", target: "notifications" },
        ],
      },
      {
        name: "notify-worker",
        usageModel: "bundled",
        compatibilityDate: "2026-04-15",
        url: "https://notify-worker.sample-team.workers.dev",
        bindings: [{ type: "secret_text", name: "SENDGRID_KEY" }],
      },
    ],
    queues: [
      {
        id: "q1",
        name: "image-jobs",
        producers: [{ script: "api-gateway" }],
        consumers: [{ script: "image-resizer" }],
        producerCount: 1,
        consumerCount: 1,
        settings: { maxBatchSize: 10, maxRetries: 3, deadLetterQueue: "image-jobs-dlq" },
        backlogMessages: 12,
        backlogBytes: 4096,
      },
      {
        id: "q2",
        name: "notifications",
        producers: [{ script: "api-gateway" }, { script: "image-resizer" }],
        consumers: [{ script: "notify-worker" }],
        producerCount: 2,
        consumerCount: 1,
        settings: { maxBatchSize: 5, maxRetries: 5 },
        backlogMessages: 0,
        backlogBytes: 0,
      },
    ],
    buckets: [{ name: "uploads" }, { name: "thumbnails" }],
    warnings: [],
    fetchedAt: new Date().toISOString(),
  };
}
