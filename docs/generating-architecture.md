# Generating `architecture.md` from your code

Stoa's diagram is driven by a fenced ` ```stoa ` block in `architecture.md`. For
an existing repo, the fastest way to get one is to let **Claude Code** generate
it — Stoa ships a skill that makes Claude a stack-agnostic reader of your codebase.

## How to do it

In a Claude Code session in your repo:

> "Generate an architecture.md for this repo."

Claude (via the bundled `stoa` skill) will:

1. **Inventory the stack** — read manifests and config (`package.json`,
   `requirements.txt`, `go.mod`, `prisma/schema.prisma`, `wrangler.toml`,
   `docker-compose.yml`, framework configs, SQL migrations) to find your
   components.
2. **Identify components → nodes** — one node per real thing (frontend, API
   service, worker, queue, database/table, storage, auth provider, external SaaS),
   mapped to the closest DSL type.
3. **Trace connections → edges** — read the code for who actually calls/reads/
   writes what: client → API, API → database, API → queue → worker, app → auth,
   app → external service, table → table (foreign keys).
4. **Write the block** — a single ` ```stoa ` block into `architecture.md` at the
   repo root (or `docs/` if that's where your docs live). It won't overwrite an
   existing block without asking.

Then reload Stoa to see the diagram.

## It's conservative by design

The skill declares only connections it can actually see in the code. If a flow is
dynamic or ambiguous, it leaves it out (or flags it) rather than inventing one —
an incomplete diagram is better than a wrong one. Review the result and edit it to
match your intended design; `architecture.md` is yours to own.

## The DSL, briefly

```stoa
frontend:web "Web App"
web -> service:api "API server"
api -> table:users
api -> queue:jobs -> worker:processor
processor -> storage:uploads
web -> auth:auth
# foreign key
table:orders -> users
```

- `type:id "Label"` — a node. After first mention, the bare `id` re-refers to it.
- `a -> b -> c` — flows a→b and b→c.
- `#` — a comment.

**Node types:** `frontend`, `service` (backend/API or external SaaS), `worker`,
`function`, `queue`, `table`, `database`, `rpc`, `edge_function`, `storage`,
`bucket`, `auth`. When unsure, use `service` for app/server components and
`database`/`table` for data.

## Without Claude

You can always write the block by hand, or click **Scaffold a starter** in the
GUI's empty state for a minimal `frontend:web` block to grow from. For a runnable
reference, `npx stoa-plugin init my-app` scaffolds a starter with the design
pre-wired.

See also: [getting-started.md](getting-started.md).
