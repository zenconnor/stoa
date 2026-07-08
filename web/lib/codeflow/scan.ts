// Code-flow scanner — server-only. Walks the target repo's TS/JS, runs the
// applicable detectors from the catalog, and returns detected edges. Regex /
// heuristic and deliberately conservative: an uncertain detection is reported as
// `resolved: false` (→ "unresolved" in verification), never a false drift.
//
// See docs/code-flow-engine.md.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { detectStack, readEnvValues, readStoaConfig } from "./config";
import type { CodeFlowResult, DetectedEdge, StoaConfig } from "./types";

const SKIP_DIRS = new Set([
  "node_modules",
  ".next",
  ".git",
  "dist",
  "dist-npm",
  "build",
  "out",
  "coverage",
  ".turbo",
  ".vercel",
  ".wrangler",
]);
const EXT = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs"]);
const MAX_FILES = 3000;
const MAX_BYTES = 512 * 1024;

function walk(dir: string): string[] {
  const files: string[] = [];
  const visit = (d: string) => {
    if (files.length >= MAX_FILES) return;
    let entries: import("node:fs").Dirent[];
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (files.length >= MAX_FILES) return;
      const full = path.join(d, e.name);
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name) && !e.name.startsWith(".")) visit(full);
      } else if (EXT.has(path.extname(e.name))) {
        files.push(full);
      }
    }
  };
  visit(dir);
  return files;
}

// ---- Worker-URL resolver (the env → Cloudflare-sync linchpin) --------------

function host(u: string): string | null {
  try {
    return new URL(u.trim()).host.toLowerCase();
  } catch {
    return null;
  }
}

function makeWorkerMatcher(workers: { name: string; url?: string | null }[]) {
  const byHost = new Map<string, string>();
  for (const w of workers) {
    if (w.url) {
      const h = host(w.url);
      if (h) byHost.set(h, w.name);
    }
  }
  return (value: string): string | null => {
    const h = host(value);
    return h ? (byHost.get(h) ?? null) : null;
  };
}

// Given a fetch base token, figure out which env var holds its value, then map
// that env value to a synced worker.
function resolveWorker(
  baseToken: string,
  fileContent: string,
  config: StoaConfig,
  envValues: Map<string, string>,
  matchWorker: (v: string) => string | null,
): { workerId: string | null } {
  const convFrom = config.conventions?.workerBaseUrl?.from;
  const convEnv = config.conventions?.workerBaseUrl?.env;

  const envFromExpr = (expr: string): string | undefined => {
    const m = expr.match(/(?:process\.env|import\.meta\.env)\.([A-Za-z0-9_]+)/);
    if (m) return m[1];
    if (convFrom && convEnv && expr.includes(convFrom)) return convEnv;
    return undefined;
  };

  let envName = envFromExpr(baseToken);
  // Plain identifier (e.g. API_URL): trace its definition in the same file.
  if (!envName && /^[A-Za-z_$][\w$]*$/.test(baseToken)) {
    const def = fileContent.match(
      new RegExp(`(?:const|let|var)\\s+${baseToken}\\s*=\\s*([^\\n;]+)`),
    );
    if (def) envName = envFromExpr(def[1]);
  }
  if (!envName) return { workerId: null };

  const value = envValues.get(envName);
  if (!value) return { workerId: null };
  return { workerId: matchWorker(value) };
}

// ---- Detectors (the catalog, v1) -------------------------------------------

const RE_FROM = /\.from\(\s*['"`]([A-Za-z0-9_]+)['"`]/g;
const RE_RPC = /\.rpc\(\s*['"`]([A-Za-z0-9_]+)['"`]/g;
const RE_STORAGE = /\.storage\.from\(\s*['"`]([A-Za-z0-9_-]+)['"`]/g;
const RE_FETCH = /fetch\(\s*[`'"]?\s*\$?\{?\s*([A-Za-z_$][\w$]*(?:\.[\w$]+)*)/g;

function add(edges: DetectedEdge[], e: DetectedEdge) {
  const key = (x: DetectedEdge) => `${x.fromType}|${x.toType}|${x.toId}`;
  const existing = edges.find((x) => key(x) === key(e));
  if (!existing) edges.push(e);
}

export function scanCodeFlows(
  dir: string,
  cfWorkers: { name: string; url?: string | null }[],
): CodeFlowResult {
  const config = readStoaConfig(dir);
  const stack = detectStack(dir, config);
  const envValues = readEnvValues(dir);
  const matchWorker = makeWorkerMatcher(cfWorkers);

  const detected: DetectedEdge[] = [];
  const detectorsRun: string[] = [];
  const warnings: string[] = [];

  const runSupabase = stack.includes("supabase-js");
  const runFetch =
    stack.includes("next") || stack.includes("react") || !!config.conventions?.workerBaseUrl;
  if (runSupabase) detectorsRun.push("supabase-js-data-access");
  if (runFetch) detectorsRun.push("fetch-env-worker-url");

  if (!existsSync(dir)) return { detected, stack, detectorsRun, filesScanned: 0, warnings };

  const files = walk(dir);
  let scanned = 0;

  for (const file of files) {
    let content: string;
    try {
      if (statSync(file).size > MAX_BYTES) continue;
      content = readFileSync(file, "utf-8");
    } catch {
      continue;
    }
    scanned++;
    const rel = path.relative(dir, file);

    // supabase-js-data-access: only on files that touch a supabase client.
    if (runSupabase && /supabase/i.test(content)) {
      for (const m of content.matchAll(RE_FROM)) {
        add(detected, {
          fromType: "frontend",
          toType: "table",
          toId: m[1],
          confidence: "high",
          resolved: true,
          via: `supabase.from('${m[1]}')`,
          file: rel,
        });
      }
      for (const m of content.matchAll(RE_RPC)) {
        add(detected, {
          fromType: "frontend",
          toType: "rpc",
          toId: m[1],
          confidence: "high",
          resolved: true,
          via: `supabase.rpc('${m[1]}')`,
          file: rel,
        });
      }
      for (const m of content.matchAll(RE_STORAGE)) {
        add(detected, {
          fromType: "frontend",
          toType: "sb_storage",
          toId: m[1],
          confidence: "high",
          resolved: true,
          via: `supabase.storage.from('${m[1]}')`,
          file: rel,
        });
      }
      if (/\.auth\./.test(content)) {
        add(detected, {
          fromType: "frontend",
          toType: "auth",
          toId: "",
          confidence: "high",
          resolved: true,
          via: "supabase.auth",
          file: rel,
        });
      }
    }

    // fetch-env-worker-url: outbound HTTP whose base resolves to a worker.
    if (runFetch) {
      for (const m of content.matchAll(RE_FETCH)) {
        const base = m[1];
        if (base === "fetch" || base.startsWith("http")) continue;
        const { workerId } = resolveWorker(base, content, config, envValues, matchWorker);
        if (workerId) {
          add(detected, {
            fromType: "frontend",
            toType: "worker",
            toId: workerId,
            confidence: "medium",
            resolved: true,
            via: `fetch(${base})`,
            file: rel,
          });
        } else if (/url|api/i.test(base)) {
          // Looks like a worker/API call but we couldn't pin it — unresolved.
          add(detected, {
            fromType: "frontend",
            toType: "worker",
            toId: "",
            confidence: "low",
            resolved: false,
            via: `fetch(${base})`,
            file: rel,
          });
        }
      }
    }
  }

  if (files.length >= MAX_FILES) warnings.push(`Scan capped at ${MAX_FILES} files.`);
  return { detected, stack, detectorsRun, filesScanned: scanned, warnings };
}
