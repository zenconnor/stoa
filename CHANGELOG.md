# Changelog

All notable changes to `stoa-plugin` are documented here. This project follows
[Semantic Versioning](https://semver.org/).

## 0.0.1 — Initial MVP release

First public release. A connection-free **architecture visualizer** distributed
as an npm package, plus a Claude Code skill that generates the design from code.

### Added
- **CLI** — `npx stoa-plugin <repo>` boots a localhost GUI (`127.0.0.1` only) that
  renders the repo's `architecture.md` (a fenced ` ```stoa ` block) as a schematic
  diagram. No accounts or connections required.
- **`architecture.md` resolution** — read from the repo **root** or
  **`docs/architecture.md`** (root wins). Stoa never overwrites the file.
- **Claude Code skill** — bundled and auto-installed to `~/.claude/skills/stoa`
  on first run (opt out with `--no-skill`). Acts as a stack-agnostic generator:
  reads an existing codebase and writes the ` ```stoa ` block.
- **`stoa init`** — scaffold a ready-to-visualize starter project.
- **Blueprint view** — schematic diagram with typed nodes (frontend, service,
  worker, queue, table, storage, auth, …) and the declared flows; foreign-key
  links rendered as dimmed data-model edges.
- **Optional, experimental** — Cloudflare and Supabase tabs to connect, Sync, and
  verify nodes against live resources (green/red/gray). Tokens stay in
  `~/.config/stoa/`; the Supabase `service_role` key never leaves the server.
- **Dev-server launcher** — auto-picks a free port and announces the URL.

### Notes
- Requires **Node ≥ 18.18**; no other runtime.
- The diagram needs only a ` ```stoa ` block — live verification is optional.
- A programmatic, in-package architecture generator (no Claude required) is
  planned for a later release.
