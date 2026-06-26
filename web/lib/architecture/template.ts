// Generates a starter architecture.md from whatever resources currently exist
// (the code scan + synced Cloudflare/Supabase exports). It's a scaffold the
// user / Claude Code then edits to express the intended design.

interface CfJson {
  workers?: { name: string }[];
  queues?: { name: string; producerWorkers?: string[]; consumerWorkers?: string[] }[];
  buckets?: { name: string }[];
}
interface SbJson {
  tables?: { name: string }[];
  edgeFunctions?: { slug: string }[];
  buckets?: { name: string }[];
  auth?: unknown;
}

export function generateBlueprintMarkdown(cf: CfJson | null, sb: SbJson | null): string {
  const lines: string[] = ["frontend:web \"Frontend\"", ""];

  const workers = cf?.workers ?? [];
  for (const w of workers) lines.push(`web -> worker:${w.name} "${w.name}"`);

  for (const q of cf?.queues ?? []) {
    for (const pw of q.producerWorkers ?? []) lines.push(`${pw} -> queue:${q.name} "${q.name}"`);
    for (const cw of q.consumerWorkers ?? []) lines.push(`queue:${q.name} -> ${cw}`);
  }

  for (const b of cf?.buckets ?? []) lines.push(`storage:${b.name} "${b.name}"`);

  if ((sb?.tables ?? []).length) {
    lines.push("", "# Supabase tables — wire these to the worker/function that uses them:");
    for (const t of sb!.tables!) lines.push(`table:${t.name} "${t.name}"`);
  }
  for (const ef of sb?.edgeFunctions ?? []) lines.push(`edge_function:${ef.slug} "${ef.slug}"`);
  for (const b of sb?.buckets ?? []) lines.push(`bucket:${b.name} "${b.name}"`);
  if (sb?.auth) lines.push(`auth:auth "Auth"`);

  return `# Architecture

The intended architecture for this project, declared in the \`stoa\` block below —
Stoa renders it as a diagram. This is a minimal starter; edit the flows to express
your design. Tokens are \`type:id\`; \`->\` connects them. Types: frontend, service,
function, worker, queue, storage, table, rpc, edge_function, bucket, auth.

Tip: ask Claude Code to flesh this out from your code ("generate an architecture.md
for this repo"). Optionally connect the Cloudflare/Supabase tabs and Sync to verify
each node against live resources (green = built, red = drift).

\`\`\`stoa
${lines.join("\n")}
\`\`\`
`;
}
