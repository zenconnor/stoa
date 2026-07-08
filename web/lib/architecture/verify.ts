// Server-only verification engine for the Blueprint view.
//
// Reads the intended architecture (architecture.md) and checks every declared
// node against reality:
//   - codebase       -> Node-side frontend detection (the `frontend` node)
//   - Cloudflare      -> cloudflare-resources.json    (workers / queues / buckets)
//   - Supabase        -> supabase-resources.json      (tables / functions / etc.)
//
// Each node becomes verified (exists), drift (declared but missing), or unknown
// (no source available to check). Resources that exist but aren't declared are
// reported as "unplanned" issues.

import { existsSync, promises as fs, readFileSync } from "node:fs";
import path from "node:path";

import type { CodeFlowResult } from "../codeflow/types";
import { targetDir } from "../paths";
import type { ArchEdge, ArchNode, Architecture, NodeStatus, Tier } from "../types";
import { verifyEdges } from "./edges";
import { parseBlueprint } from "./parse";
import type { BlueprintResult, IntendedArchitecture, Issue } from "./types";

// architecture.md may live at the repo root or under docs/. Read resolution
// prefers an existing file (root first, then docs/); when neither exists we
// default to the root for scaffolding.
const blueprintCandidates = () => [
  path.join(targetDir(), "architecture.md"),
  path.join(targetDir(), "docs", "architecture.md"),
];
const blueprintFile = () => {
  const candidates = blueprintCandidates();
  return candidates.find((p) => existsSync(p)) ?? candidates[0];
};
const cfFile = () => path.join(targetDir(), "cloudflare-resources.json");
const sbFile = () => path.join(targetDir(), "supabase-resources.json");

// type -> graph tier (for coloring) and a human label.
const TYPE_TIER: Record<string, Tier> = {
  frontend: "client",
  service: "service",
  function: "function",
  worker: "worker",
  queue: "queue",
  storage: "storage",
  table: "table",
  rpc: "rpc",
  edge_function: "edge_function",
  bucket: "sb_storage",
  auth: "auth",
  database: "database",
};
const TYPE_LABEL: Record<string, string> = {
  frontend: "Frontend",
  service: "Service",
  function: "Function",
  worker: "Cloudflare Worker",
  queue: "Cloudflare Queue",
  storage: "Cloudflare R2",
  table: "Supabase Table",
  rpc: "Supabase RPC",
  edge_function: "Supabase Edge Fn",
  bucket: "Supabase Bucket",
  auth: "Supabase Auth",
  database: "Database",
};

export interface Sources {
  code: { hasClient: boolean } | null;
  cf: { workers: Set<string>; queues: Set<string>; buckets: Set<string> } | null;
  sb: {
    tables: Set<string>;
    functions: Set<string>;
    edgeFunctions: Set<string>;
    buckets: Set<string>;
    auth: boolean;
  } | null;
}

const lowerSet = (arr: unknown[], key: string) =>
  new Set(
    arr.map((x) => String((x as Record<string, unknown>)[key] ?? "").toLowerCase()).filter(Boolean),
  );

// Works for both the resource *export* JSON and the live resource objects —
// they share the same field names (workers[].name, tables[].name, etc.).
export function normalizeCf(obj: any): Sources["cf"] {
  return {
    workers: lowerSet(obj?.workers ?? [], "name"),
    queues: lowerSet(obj?.queues ?? [], "name"),
    buckets: lowerSet(obj?.buckets ?? [], "name"),
  };
}
export function normalizeSb(obj: any): Sources["sb"] {
  return {
    tables: lowerSet(obj?.tables ?? [], "name"),
    functions: lowerSet(obj?.functions ?? [], "name"),
    edgeFunctions: lowerSet(obj?.edgeFunctions ?? [], "slug"),
    buckets: lowerSet(obj?.buckets ?? [], "name"),
    auth: !!obj?.auth,
  };
}
// Node-side frontend detection — replaces the old Python scanner for the
// Blueprint's `frontend` node. We only confirm "is there a frontend here?";
// richer code scanning (services/functions) is on the roadmap.
const FRONTEND_DEPS = [
  "next",
  "react",
  "react-dom",
  "vue",
  "svelte",
  "@sveltejs/kit",
  "vite",
  "astro",
  "nuxt",
  "solid-js",
  "preact",
  "@angular/core",
  "@remix-run/react",
  "gatsby",
];
const FRONTEND_CONFIGS = [
  "next.config.js",
  "next.config.mjs",
  "next.config.ts",
  "vite.config.js",
  "vite.config.ts",
  "svelte.config.js",
  "astro.config.mjs",
  "nuxt.config.ts",
  "remix.config.js",
];

export function detectFrontend(dir: string): boolean {
  try {
    const pkg = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf-8"));
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    if (FRONTEND_DEPS.some((d) => deps[d])) return true;
  } catch {
    /* no readable package.json */
  }
  if (FRONTEND_CONFIGS.some((c) => existsSync(path.join(dir, c)))) return true;
  return (
    existsSync(path.join(dir, "app")) ||
    existsSync(path.join(dir, "pages")) ||
    existsSync(path.join(dir, "src", "app"))
  );
}

async function readJson(file: string): Promise<any | null> {
  try {
    return JSON.parse(await fs.readFile(file, "utf-8"));
  } catch {
    return null;
  }
}

export async function loadRealSources(): Promise<Sources> {
  const [cf, sb] = await Promise.all([readJson(cfFile()), readJson(sbFile())]);
  return {
    code: detectFrontend(targetDir()) ? { hasClient: true } : null,
    cf: cf ? normalizeCf(cf) : null,
    sb: sb ? normalizeSb(sb) : null,
  };
}

/** The existing architecture.md path relative to the target repo, or null. */
export function blueprintLocation(): string | null {
  const found = blueprintCandidates().find((p) => existsSync(p));
  return found ? path.relative(targetDir(), found) : null;
}

export async function readBlueprintFile(): Promise<string | null> {
  try {
    return await fs.readFile(blueprintFile(), "utf-8");
  } catch {
    return null;
  }
}

export async function writeBlueprintFile(md: string): Promise<void> {
  const file = blueprintFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, md, "utf-8");
}

// ---- Verification ---------------------------------------------------------

function checkNode(
  type: string,
  id: string,
  sources: Sources,
): { status: NodeStatus; issue?: Issue } {
  const lid = id.toLowerCase();
  const drift = (provider: string): { status: NodeStatus; issue: Issue } => ({
    status: "drift",
    issue: {
      severity: "drift",
      node: id,
      message: `Declared ${type} "${id}" is not present in ${provider}.`,
    },
  });

  switch (type) {
    case "frontend":
      // Node-side detection: a present code source means a frontend was found.
      return sources.code ? { status: "verified" } : { status: "unknown" };
    case "service":
    case "function":
      // Matching code-side services/functions needs the (roadmapped) real-repo
      // scanner; until then they can't be confirmed.
      return { status: "unknown" };
    case "worker":
      if (!sources.cf) return { status: "unknown" };
      return sources.cf.workers.has(lid) ? { status: "verified" } : drift("Cloudflare");
    case "queue":
      if (!sources.cf) return { status: "unknown" };
      return sources.cf.queues.has(lid) ? { status: "verified" } : drift("Cloudflare");
    case "storage":
      if (!sources.cf) return { status: "unknown" };
      return sources.cf.buckets.has(lid) ? { status: "verified" } : drift("Cloudflare R2");
    case "table":
      if (!sources.sb) return { status: "unknown" };
      return sources.sb.tables.has(lid) ? { status: "verified" } : drift("Supabase");
    case "rpc":
      if (!sources.sb) return { status: "unknown" };
      return sources.sb.functions.has(lid) ? { status: "verified" } : drift("Supabase");
    case "edge_function":
      if (!sources.sb) return { status: "unknown" };
      return sources.sb.edgeFunctions.has(lid) ? { status: "verified" } : drift("Supabase");
    case "bucket":
      if (!sources.sb) return { status: "unknown" };
      return sources.sb.buckets.has(lid) ? { status: "verified" } : drift("Supabase Storage");
    case "auth":
      if (!sources.sb) return { status: "unknown" };
      return sources.sb.auth ? { status: "verified" } : drift("Supabase");
    default:
      return { status: "unknown" };
  }
}

/** Resources that exist but were never declared in architecture.md. */
function findUnplanned(intended: IntendedArchitecture, sources: Sources): Issue[] {
  const declared = (type: string) =>
    new Set(intended.nodes.filter((n) => n.type === type).map((n) => n.id.toLowerCase()));
  const issues: Issue[] = [];
  const scan = (set: Set<string> | undefined, declaredType: string, provider: string) => {
    if (!set) return;
    const dec = declared(declaredType);
    for (const name of set) {
      if (!dec.has(name)) {
        issues.push({
          severity: "unplanned",
          message: `${provider} ${declaredType} "${name}" exists but is not in architecture.md.`,
        });
      }
    }
  };
  scan(sources.cf?.workers, "worker", "Cloudflare");
  scan(sources.cf?.queues, "queue", "Cloudflare");
  scan(sources.sb?.tables, "table", "Supabase");
  scan(sources.sb?.edgeFunctions, "edge_function", "Supabase");
  return issues;
}

/** Read the raw export-shape resource JSON (needed for edge/binding checks). */
export async function loadRawResources(): Promise<{ cfJson: any | null; sbJson: any | null }> {
  const [cfJson, sbJson] = await Promise.all([readJson(cfFile()), readJson(sbFile())]);
  return { cfJson, sbJson };
}

export function verify(
  intended: IntendedArchitecture,
  sources: Sources,
  opts: { sample: boolean; verifiedAt: string },
  edgeData?: { cfJson: any | null; sbJson: any | null; code: CodeFlowResult | null },
): BlueprintResult {
  const issues: Issue[] = [];
  const summary = { verified: 0, drift: 0, unknown: 0 };

  const nodes: ArchNode[] = intended.nodes.map((n) => {
    const { status, issue } = checkNode(n.type, n.id, sources);
    if (issue) issues.push(issue);
    summary[status]++;
    return {
      id: n.id,
      label: n.label,
      tier: TYPE_TIER[n.type] ?? "service",
      tech: TYPE_LABEL[n.type] ?? n.type,
      column: 0,
      meta: {},
      status,
    };
  });

  // Edge (flow) verification: declared flows vs detected code flows + bindings.
  const edgeResult = edgeData
    ? verifyEdges(intended, edgeData.cfJson, edgeData.sbJson, edgeData.code)
    : null;

  const edges: ArchEdge[] = intended.edges.map((e) => ({
    from: e.from,
    to: e.to,
    label: "",
    kind: "flow",
    status: edgeResult?.statusByKey.get(`${e.from}->${e.to}`),
  }));

  issues.push(...findUnplanned(intended, sources));
  if (edgeResult) issues.push(...edgeResult.issues);

  const architecture: Architecture = {
    app: opts.sample ? "Blueprint (sample)" : "Architecture Blueprint",
    scannedAt: opts.verifiedAt,
    nodes,
    edges,
  };

  return {
    architecture,
    issues,
    summary,
    edgeSummary: edgeResult?.summary,
    sources: { code: !!sources.code, cloudflare: !!sources.cf, supabase: !!sources.sb },
    hasBlueprint: intended.nodes.length > 0,
    verifiedAt: opts.verifiedAt,
    sample: opts.sample,
  };
}

export { parseBlueprint };
