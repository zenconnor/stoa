---
name: stoa
description: Use with Stoa (the stoa-plugin CLI/GUI) to visualize or maintain an app's architecture. Especially — GENERATE or update architecture.md (a fenced "```stoa" block) from an existing codebase of ANY stack by reading how the code is connected: map the frontend, API services/workers, serverless functions, queues, databases/tables, object storage, auth, and external services into the stoa DSL and write it to the repo (root or docs/). Also applies when the repo already contains Stoa artifacts (architecture.md, cloudflare-resources.json, supabase-resources.json) — read them so work follows the declared design and uses the project's real bindings instead of inventing infrastructure. Trigger when the user wants to see/diagram/document their architecture, run stoa-plugin, or asks the coding agent to create or update a stoa block.
---

# Stoa

Stoa (`stoa-plugin`) opens a localhost GUI that renders a repo's **intended
architecture** — declared as a fenced ` ```stoa ` block in `architecture.md` — as
a schematic diagram. It optionally verifies that design against live Cloudflare /
Supabase resources, but the core is the visualizer: **no accounts or connections
are required to see the diagram.**

This skill makes you (a) **generate** an `architecture.md` from a codebase, and
(b) **work in alignment** with an existing one.

---

## The `architecture.md` DSL

One fenced ` ```stoa ` block. Each line is a flow of typed nodes; `->` connects
them; `#` starts a comment.

```stoa
frontend:web "Web App"
web -> service:api "API server"
api -> table:users
api -> queue:jobs -> worker:processor
processor -> storage:uploads
web -> auth:auth "Auth"
```

- A node is `type:id` with an optional `"Label"`. After first mention, the bare
  `id` re-refers to it. `a -> b -> c` makes edges a→b and b→c.
- **Node types** (pick the closest; everything maps to one of these):

  | type | use for |
  | --- | --- |
  | `frontend` | web/mobile client (Next, React, Vue, Svelte, Flutter, plain SPA) |
  | `service` | a backend/API server or microservice (Express, Fastify, NestJS, Rails, Django, FastAPI, Go/Spring) — and external SaaS (Stripe, OpenAI/Claude, Resend, Twilio) |
  | `worker` | a background/async processor or a Cloudflare Worker |
  | `function` | a serverless function (AWS Lambda, GCP/Vercel function) |
  | `queue` | a message/job queue (Cloudflare Queues, SQS, BullMQ/Redis, RabbitMQ, Kafka topic) |
  | `table` | a database table |
  | `database` | a datastore as a whole (when you don't enumerate tables) |
  | `rpc` | a stored procedure / DB function (Postgres function, Supabase RPC) |
  | `edge_function` | a Supabase Edge Function (or similar edge serverless) |
  | `storage` | object storage (Cloudflare R2, AWS S3, GCS) |
  | `bucket` | a specific Supabase Storage bucket |
  | `auth` | an auth provider (Supabase Auth, Auth0, Clerk, Firebase Auth, custom JWT) |

  When in doubt, use `service` for app/server components and `database`/`table`
  for data. Stoa renders unknown types too, just without a specific color.

`architecture.md` may live at the **repo root** or **`docs/architecture.md`**
(Stoa reads either; root wins if both exist). Stoa never overwrites it — it's
yours / Claude's.

---

## Generating `architecture.md` from a codebase (the main job)

When the user wants to visualize an existing repo and there's no ` ```stoa `
block yet, read the code and write one. Works for any stack — you are the
stack-agnostic reader. Be **conservative**: declare only connections you can
actually see; never invent infrastructure, binding names, or flows.

**1. Inventory the stack.** Read manifests and config, not just source:
`package.json` / `requirements.txt` / `go.mod` / `Gemfile` / `pom.xml`;
framework config (`next.config`, `vite.config`, `vercel.json`, `serverless.yml`,
`wrangler.toml`, `Dockerfile`, `docker-compose.yml`); data layer
(`prisma/schema.prisma`, Drizzle schema, `supabase/migrations/*.sql`, raw SQL,
ORM models). This tells you which components exist.

**2. Identify components → nodes.** One node per real component. Give each a
stable, lowercase `id` (the service name, table name, queue name). Map it to the
closest type from the table above.

**3. Trace connections → edges.** Read the code for who actually talks to what:
- `frontend -> service/worker` — client `fetch`/`axios`/SDK calls to an API base URL.
- `service -> table/database` — ORM calls, SQL, `supabase.from(...)`, model queries.
- `service -> queue` then `queue -> worker` — enqueue (producer) and the consumer handler.
- `service -> storage/bucket` — object uploads/downloads (S3/R2/Supabase storage).
- `app -> auth` — login/session/JWT verification.
- `app -> service` (external) — SDK calls to Stripe, OpenAI/Anthropic, Resend, etc.
- `table -> table` — foreign-key relationships (data model).

**4. Stay conservative.** If a flow is dynamic or you can't confirm it, leave it
out (or add a `# review:` comment) and tell the user — an incomplete diagram
beats a wrong one. Don't guess URLs, keys, or names.

**5. Write the block.** Put a single ` ```stoa ` block in `architecture.md` at
the repo root (or under `docs/` if the project keeps docs there). Add a short
prose intro above it. Don't overwrite an existing block without asking.

**6. Visualize.** Tell the user to run `npx stoa-plugin .` (or restart it) to see
the diagram. They edit the block to reflect intended design; you keep it current.

### Example — a generic stack (React + Express + Postgres + Redis + S3 + Stripe)

```stoa
# Derived from the code: SPA -> API -> Postgres, with an async email worker.
frontend:web "React SPA"
web -> service:api "Express API"
web -> auth:auth "JWT auth"
api -> table:users
api -> table:orders
api -> queue:emails "Redis/BullMQ"
queue:emails -> worker:mailer "email worker"
api -> storage:receipts "S3"
api -> service:stripe "Stripe"
# data model
orders -> users
```

### Example — Cloudflare + Supabase stack

```stoa
frontend:web "Next.js" -> auth:supabase-auth "Supabase Auth"
web -> worker:api "Cloudflare Worker"
api -> table:submissions
api -> queue:reports -> api          # worker is also the consumer
api -> bucket:uploads "Supabase Storage"
```

---

## Working against an existing architecture

Once a design exists, follow it:

- **Honor the declared flows.** Reuse the components in `architecture.md`. Adding
  a resource or connection that isn't in the design is "drift" — call it out;
  Stoa's Blueprint flags it. If the change is genuinely new, offer to update the
  block so intent and reality stay aligned.
- **If the repo has synced resource files** (`cloudflare-resources.json`,
  `supabase-resources.json`, `CLOUDFLARE.md`, `SUPABASE.md`), they describe the
  **real** infrastructure with ready-to-paste `wrangler.toml` / `supabase-js`
  bindings. Use those exact bindings (queue names, bucket names, worker URLs,
  table/column names) — never guess. Initialize Supabase with the file's `url` +
  `anonKey`; the **`service_role` key is intentionally absent** — never hardcode
  it; if a server-side admin client is needed, have the user supply it via env.
- **Credentials live in `~/.config/stoa/`**, never in the repo — don't look for
  or write tokens in the project.

---

## Notes

- The visualizer needs nothing but `architecture.md`. Live Cloudflare/Supabase
  verification is optional and lights nodes green/red after the user connects and
  "Syncs" those tabs; without it, nodes render gray (`unknown`) — that's expected.
- Synced resource files are the source of truth for *what exists*;
  `architecture.md` is the source of truth for *what should exist*. If reality
  seems to disagree with the files, ask the user to re-sync in the Stoa GUI.
