// Map live Cloudflare resources into the generic Architecture graph shape so
// the existing schematic <ArchitectureGraph> can render them unchanged.

import type { Architecture, ArchEdge, ArchNode } from "../types";
import type { CfResources } from "./types";

export function resourcesToArchitecture(
  res: CfResources,
  accountName: string,
): Architecture {
  const nodes: ArchNode[] = [];
  const edges: ArchEdge[] = [];

  // Worker nodes (column 0 / 2 — dagre handles real placement; column is only a
  // hint and unused by the dagre layout, so we leave it at 0).
  const workerNames = new Set(res.workers.map((w) => w.name));
  for (const w of res.workers) {
    nodes.push({
      id: `worker:${w.name}`,
      label: w.name,
      tier: "worker",
      tech: w.usageModel ? `Worker · ${w.usageModel}` : "Worker",
      column: 0,
      meta: { modifiedOn: w.modifiedOn ?? null },
    });
  }

  // Queue nodes + producer/consumer edges.
  for (const q of res.queues) {
    const queueId = `queue:${q.name}`;
    nodes.push({
      id: queueId,
      label: q.name,
      tier: "queue",
      tech: `Queue · ${q.producerCount}→${q.consumerCount}`,
      column: 1,
      meta: { producerCount: q.producerCount, consumerCount: q.consumerCount },
    });

    // producer worker -> queue
    for (const p of q.producers) {
      if (p.script && workerNames.has(p.script)) {
        edges.push({
          from: `worker:${p.script}`,
          to: queueId,
          label: "produce",
          kind: "invoke",
        });
      }
    }
    // queue -> consumer worker
    for (const c of q.consumers) {
      if (c.script && workerNames.has(c.script)) {
        edges.push({
          from: queueId,
          to: `worker:${c.script}`,
          label: "consume",
          kind: "invoke",
        });
      }
    }
  }

  // Storage (R2) nodes — shown standalone for now (bindings come in a later pass).
  for (const b of res.buckets) {
    nodes.push({
      id: `bucket:${b.name}`,
      label: b.name,
      tier: "storage",
      tech: "R2 Bucket",
      column: 2,
      meta: { createdOn: b.createdOn ?? null },
    });
  }

  return {
    app: accountName || "Cloudflare",
    scannedAt: res.fetchedAt,
    nodes,
    edges,
  };
}
