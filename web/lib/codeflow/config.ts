// Per-repo stack + convention discovery for the code-flow engine.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import type { StoaConfig } from "./types";

/** Read the repo-resident stoa.config.json (conventions Stoa can't infer). */
export function readStoaConfig(dir: string): StoaConfig {
  try {
    return JSON.parse(readFileSync(path.join(dir, "stoa.config.json"), "utf-8")) as StoaConfig;
  } catch {
    return {};
  }
}

// Maps a package.json dependency to a stack tag the catalog selects on.
const DEP_TO_STACK: Record<string, string> = {
  "@supabase/supabase-js": "supabase-js",
  next: "next",
  react: "react",
  vue: "vue",
  svelte: "svelte",
  astro: "astro",
  nuxt: "nuxt",
  wrangler: "cloudflare-workers",
};

/** Infer the stack from package.json deps, merged with any declared stack. */
export function detectStack(dir: string, config: StoaConfig): string[] {
  const stack = new Set<string>(config.stack ?? []);
  try {
    const pkg = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf-8"));
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const [dep, tag] of Object.entries(DEP_TO_STACK)) {
      if (deps[dep]) stack.add(tag);
    }
  } catch {
    /* no package.json */
  }
  return [...stack];
}

const ENV_FILES = [".env", ".env.local", ".env.production", ".env.development"];

/** Parse KEY=VALUE pairs from the repo's .env* files. */
export function readEnvValues(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const f of ENV_FILES) {
    const p = path.join(dir, f);
    if (!existsSync(p)) continue;
    try {
      for (const raw of readFileSync(p, "utf-8").split("\n")) {
        const line = raw.trim();
        if (!line || line.startsWith("#")) continue;
        const eq = line.indexOf("=");
        if (eq === -1) continue;
        const key = line.slice(0, eq).trim();
        let val = line
          .slice(eq + 1)
          .trim()
          .replace(/^["']|["']$/g, "");
        if (key && val && !out.has(key)) out.set(key, val);
      }
    } catch {
      /* unreadable */
    }
  }
  return out;
}
