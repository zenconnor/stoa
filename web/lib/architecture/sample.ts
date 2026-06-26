// Sample blueprint + matching sample sources, so the Blueprint view can
// demonstrate green (verified) and red (drift) nodes without real files.

import { sampleResources as cfSample } from "../cloudflare/sample";
import { sampleResources as sbSample } from "../supabase/sample";
import { normalizeCf, normalizeSb, type Sources } from "./verify";

// Note: `legacy-billing` (worker) and `invoices` (table) are intentionally NOT
// in the sample resources — they show up red, as "drift to resolve".
export function sampleBlueprintMarkdown(): string {
  return `# Architecture

Intended design for the app. Stoa verifies each node below against the live
Cloudflare and Supabase resources and lights it up green or red.

\`\`\`stoa
frontend:web "Next.js Frontend"

web -> worker:api-gateway "API Gateway"
api-gateway -> table:users "Users"
api-gateway -> table:projects "Projects"
api-gateway -> queue:image-jobs "Image Jobs"
queue:image-jobs -> worker:image-resizer "Image Resizer"
image-resizer -> bucket:avatars "Avatars"
image-resizer -> table:tasks "Tasks"

# Planned but not built yet — these light up red:
api-gateway -> worker:legacy-billing "Legacy Billing"
api-gateway -> table:invoices "Invoices"
\`\`\`
`;
}

export function sampleSources(): Sources {
  return {
    code: { hasClient: true },
    cf: normalizeCf(cfResourcesAsExport()),
    sb: normalizeSb(sbResourcesAsExport()),
  };
}

// The verify normalizers read .workers[].name etc. — the sample resource objects
// already expose those fields, so we can pass them straight through.
function cfResourcesAsExport() {
  const r = cfSample();
  return { workers: r.workers, queues: r.queues, buckets: r.buckets };
}
function sbResourcesAsExport() {
  const r = sbSample();
  return {
    tables: r.tables,
    functions: r.functions,
    edgeFunctions: r.edgeFunctions,
    buckets: r.buckets,
    auth: r.auth,
  };
}
