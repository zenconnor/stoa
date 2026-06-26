# Stoa — Code-Flow Detection Engine (design)

How Stoa backs out the **data flows** in a codebase (frontend → worker → queue →
Supabase, etc.) and verifies them against the intended design in
`architecture.md`. This complements the existing node-existence verification with
**edge verification**.

## The problem

The Blueprint verifies that declared *components exist* (a worker named
`api-gateway` is in the Cloudflare sync, a `users` table is in Supabase). It does
**not** yet verify they're *wired together* as `architecture.md` declares. A build
where every component exists but the frontend talks straight to Supabase instead
of through the worker would pass all-green.

Some wiring is recoverable without reading code — provider metadata records it
(queue `producerWorkers`/`consumerWorkers`, worker R2 bindings, table FKs). The
rest lives only in **code** (`fetch(workerUrl)`, `supabase.from('t')`,
`.auth.…`). This engine recovers the code-level flows.

## Principle: a Stoa-owned **catalog** + a repo-resident **declaration**

Detection is a **registry of capabilities**, not a monolith. Each detector is a
small declarative entry describing the stack it applies to, the signals it looks
for, and the edges it emits. The engine **selects** which detectors run from the
repo's signals.

```jsonc
// a catalog entry (Stoa-owned, extensible)
{
  "id": "supabase-js-data-access",
  "appliesWhen": { "deps": ["@supabase/supabase-js"] },
  "signals": [
    { "match": ".from('<table>')",         "edge": "→ table:<table>",   "confidence": "high" },
    { "match": ".rpc('<fn>')",             "edge": "→ rpc:<fn>",        "confidence": "high" },
    { "match": ".storage.from('<bucket>')","edge": "→ bucket:<bucket>", "confidence": "high" },
    { "match": ".auth.",                   "edge": "→ auth",            "confidence": "high" }
  ]
},
{
  "id": "fetch-env-worker-url",
  "appliesWhen": { "deps": ["next"], "convention": "workerBaseUrl" },
  "signals": [
    { "match": "fetch(<base>/…)", "resolveBaseVia": "env→cloudflare-sync",
      "edge": "→ worker:<resolved>", "confidence": "medium" }
  ]
},
{ "id": "cloudflare-queue-binding", "source": "synced-data" }  // no code; from producerWorkers
```

### The linchpin: resolving env-indirection via the Cloudflare sync

Worker URLs are rarely literals in code — they come from an env var
(`config.workerUrl` ← `NEXT_PUBLIC_API_URL` ← injected by Cloudflare Pages at
deploy). Stoa already knows the **real** worker URLs from the API-key sync
(`cloudflare-resources.json → workers[].url`), so it resolves which worker a
`fetch(config.workerUrl)` points at by **matching the URL it already has** — even
though the code only has an env var.

```
fetch(config.workerUrl)  →  config.workerUrl (lib/config)  →  env NEXT_PUBLIC_API_URL
                         →  value (from .env*/wrangler [vars]/stoa.config)
                         →  MATCH synced worker URLs  →  worker:fraud-worker
```

If the env is set only at deploy and isn't in the repo, the edge degrades to
`unresolved` ("frontend → a worker, which one unknown") — never a false drift.

## Two onboarding modes (the "unless it's our template" boundary)

| | Who declares the architecture / conventions | Setup |
| --- | --- | --- |
| **Stoa starter template** | **Stoa** — it authored the stack, so the template ships `architecture.md` + `stoa.config.json` pre-baked | zero |
| **Any external codebase** | **The codebase** — `architecture.md` (intent) + `stoa.config.json` (conventions) live in the repo and are read by Stoa | declare non-standard conventions |

The declaration is **repo-resident** (lives in the codebase *and* is read by
Stoa). Most of it auto-infers from `package.json` deps; `stoa.config.json` only
fills in the non-obvious bits:

```jsonc
// stoa.config.json (repo-resident; only what isn't auto-inferable)
{
  "stack": ["next", "supabase-js", "cloudflare-workers"],
  "conventions": {
    "workerBaseUrl": { "from": "config.workerUrl", "env": "NEXT_PUBLIC_API_URL" }
  }
}
```

The **skill can generate this**: for an existing repo, Claude Code reads the code
and writes `architecture.md` + `stoa.config.json`, turning "provide the
architecture to Stoa" into a one-time, agent-assisted step.

## Verification model (declared vs detected → edge status)

Compare declared edges (`architecture.md`) against detected edges (code scan +
synced bindings) and stamp each edge:

- **confirmed** (green) — declared *and* detected
- **drift** (red) — declared but **confidently not** detected (e.g. the supabase
  scanner ran and no `.from('thatTable')` exists)
- **unplanned** (orange) — detected but **not declared**
- **unresolved** (amber) — detected/declared but we couldn't pin it (deploy-time
  env, dynamic value)

**Safety rule:** a *missed* detection must yield `unresolved`/`unknown`, **never**
a false `drift`. Static analysis misses dynamic table names, computed URLs, deep
indirection — so the engine is conservative; drift is asserted only when a
high-confidence detector ran and found the path absent.

## Honest limits

- Single-repo: worker→Supabase needs the worker source present (monorepo).
- Deploy-time env may leave the worker hop `unresolved` until declared.
- Dynamic / computed values are `unresolved`. It's a strong heuristic, not a
  proof — checked against *your* declared design.

## v1 scope (what we're building first)

- **Engine:** `web/lib/codeflow/` — a detector catalog, a regex scanner over the
  repo's TS/JS, a `stoa.config.json` + `package.json` stack reader, and the
  env→CF-sync worker-URL resolver. Regex/heuristic (no new deps); conservative.
- **Detectors:** `supabase-js-data-access` (table/rpc/storage/auth literals) and
  `fetch-env-worker-url`.
- **Synced-data edges:** worker↔queue (producer/consumer), worker↔R2 (bindings),
  table↔table (FK).
- **Verification:** detected + synced edges compared to `architecture.md`; each
  edge gets a status; edges are colored in the Blueprint graph; drift/unplanned
  surface as issues.

## Roadmap beyond v1

- AST-based detection (TS parser) for robustness over regex.
- More catalog entries: tRPC, Drizzle/Prisma, KV/D1/Hyperdrive, wrangler service
  bindings, queue consumers in worker source, Supabase RLS-aware checks.
- Worker-source scanning (monorepo) for worker→Supabase / worker→queue.
- Stoa-authored starter templates with the declaration pre-wired.
- Community-contributed detectors.
