# Getting started with Stoa

Stoa visualizes your app's architecture from a single `architecture.md` file. No
accounts, no setup — install, point it at a repo, see the diagram.

## 1. Install & run

```bash
npx stoa-plugin@latest .        # run against the current repo
# or install globally
npm i -g stoa-plugin && stoa .
```

A localhost GUI opens (e.g. `http://127.0.0.1:4317`). Needs **Node ≥ 18.18** —
nothing else. On first run Stoa also installs its **Claude Code skill** into
`~/.claude/skills/stoa` (opt out with `--no-skill`).

## 2. Get an `architecture.md`

Stoa reads a fenced ` ```stoa ` block from `architecture.md` at your repo **root**
or **`docs/architecture.md`**. Three ways to have one:

### a) It already exists
Nothing to do — Stoa renders it.

### b) Generate it from your code (recommended for existing repos)
In Claude Code, ask:

> "Generate an architecture.md for this repo."

The Stoa skill reads your stack — frontend, API services/workers, queues,
databases, storage, auth, external services — traces how they connect, and writes
the ` ```stoa ` block. See [generating-architecture.md](generating-architecture.md).

### c) Write your own
The DSL is tiny — `type:id` nodes, `->` for flows:

````markdown
```stoa
frontend:web "Web App"
web -> service:api "API"
api -> table:users
api -> queue:jobs -> worker:mailer
web -> auth:auth "Auth"
```
````

Brand-new project? Scaffold a starter:

```bash
npx stoa-plugin init my-app
```

## 3. Visualize

Reload the GUI. The **Blueprint** tab renders your architecture as a schematic —
nodes by type, wired by the flows you declared. With no live connection, nodes
render neutral/gray; the diagram is the value.

Edit `architecture.md` and the diagram updates on the next verify. The file is
**yours** — Stoa never overwrites it.

## 4. (Optional) Verify against live infrastructure

If your app runs on Cloudflare and/or Supabase, the **Cloudflare** and
**Supabase** tabs let you connect with an API token and "Sync." Blueprint nodes
then light up **green** (built), **red** (drift), or stay **gray** (unverified).
Optional and experimental in 0.0.1. Tokens are stored in `~/.config/stoa/`, never
in the repo.

## Flags

`--port <n>` · `--no-open` · `--no-skill` · `--reinstall-skill` · `--version` · `--help`

## Troubleshooting

- **"no `architecture.md` found"** — use one of the options in step 2.
- **"file exists but no ` ```stoa ` block"** — your file has prose but no fenced
  ` ```stoa ` block; add one (or ask Claude to generate it).
- **Port already in use** — Stoa auto-picks a free port and prints the URL; pin
  one with `--port`.
