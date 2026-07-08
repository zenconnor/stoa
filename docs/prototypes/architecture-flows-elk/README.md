# Architecture-Flows Atlas — ELK auto-layout + C4 levels (prototype)

Experimental variant of [../architecture-flows](../architecture-flows) that swaps the
hand-authored `x/y` coordinates for **automatic layout via ELK**, and adds **C4 zoom
levels** (Context / Container / Component) with click-to-drill-in.

Same renderer aesthetic as the base atlas — zoned cards, one-flow-at-a-time
highlighting, marching-ants active edge, numbered badges, Paper/Stoa themes. What
changed:

- **Layout is computed, not authored.** Every node position and edge route comes from
  ELK (layered algorithm, one compound container per zone, orthogonal routing). No
  coordinates in the JSON — components carry only a `zone`. Deterministic; ~1 s for 65
  nodes. Zone columns are forced into trust order by excluding backward edges from the
  layout pass and drawing them with a fallback elbow.
- **C4 zoom levels** (top-bar toggle):
  - **Context** — one node per zone (system overview, ~6 boxes).
  - **Container** — datastore/infra fan-out collapses into one container each
    (27 tables → one `Database`); services stay individual (~34 boxes). Flows remap
    through the grouping, so `web → 27 tables` reads as `web → Database`.
  - **Component** — the full flat graph (~65 boxes).
- **Drill-in:** click a `▸` container to pop up its members and who reads/writes each
  (derived from the component-level flows).

This is the "auto-layout removes the authoring cost, C4 grouping removes the density"
idea end-to-end — the same `deriveC4()` grouping Stoa's `/c4` tab already does, here
driving an ELK layout instead of React Flow + dagre.

## Run

```
./setup.sh                       # fetch the elkjs bundle once (see note below)
python3 -m http.server 4321      # from this folder
open http://localhost:4321
```

The page `fetch`es its JSON, so serve it over HTTP (not `file://`).

## Files

| File | What |
| --- | --- |
| `index.html` | The renderer — ELK layout + C4 collapse + drill-in. |
| `setup.sh` | Fetches `elk.bundled.js` (elkjs 0.9.3). Run once before serving. |
| `elk.bundled.js` | elkjs browser build — **fetched by `setup.sh`, gitignored, not committed** (see note). |
| `atlases.json` | Manifest: ShopStack (large sample) + Taskly (small). |
| `large-flows.json` | Generated ~65-node synthetic app (`node gen-large.mjs`). |
| `sample-flows.json` | The small generic sample (copied from `../architecture-flows`). |
| `gen-large.mjs` | Regenerates `large-flows.json`. |

All flow data is **synthetic** (ShopStack / Taskly) — no real repository internals.

## Note: elkjs is EPL-2.0 and is not vendored

[elkjs](https://github.com/kieler/elkjs) is licensed **EPL-2.0**, which is not
GPL-compatible. This repo is **GPL-3.0**, so the bundle is deliberately **not committed**
— `setup.sh` fetches it at setup time and `.gitignore` keeps it out of the tree. That
keeps the EPL-2.0 file from being distributed inside the GPL package/history. (Manual
fallback: `npm i elkjs@0.9.3 && cp node_modules/elkjs/lib/elk.bundled.js .`)
