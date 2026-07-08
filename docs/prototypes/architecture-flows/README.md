# Architecture-Flows Atlas — how flows & components are analyzed, and how to generalize it

This folder contains a **single-page, JSON-driven flow visualizer** ([index.html](index.html))
plus one **flow document** per analyzed system (a fictional [sample-flows.json](sample-flows.json)
is included) and a manifest ([atlases.json](atlases.json)).
The page shows every component of an app on a zoned canvas; clicking a flow
("Sign in", "Stripe payment webhook", …) highlights the hops between components
step by step, with per-hop annotations, code snippets, and source-file citations.

This document explains **exactly how the flow documents are produced from a
codebase** — the analysis pipeline, the JSON contract, the layout system, and
the renderer — in enough detail that you can rebuild the same visualizer for a
different kind of architecture (cloud infrastructure, data pipelines, CI/CD,
microservice meshes) by swapping out the _analysis vocabulary_ while keeping
the pipeline and renderer unchanged.

**Ground rules that shaped everything below:**

1. **The analyzed repo is never modified.** All analysis is read-only; outputs
   land in this folder, not in the target repo.
2. **Every claim must be anchored in code.** Steps cite real file paths and
   carry near-verbatim snippets. Nothing is inferred from convention alone.
3. **Everything the user sees is data.** The renderer contains zero
   app-specific logic; adding a repo = adding one JSON file + one manifest line.

---

## 1. Pipeline overview

```
scout ──▶ inventory ──▶ trace (1 agent per flow, parallel)
                              │
                              ▼
                        adversarial verify (1 independent agent per flow)
                              │
                              ▼
                        completeness audit (critic / checklist)
                              │
                              ▼
                transform: + sections + layout coords + edge routes
                              │
                              ▼
                     <repo>-flows.json  ──▶  index.html renders it
```

| Phase        | Input                       | Output                                        | Who/what does it                      |
| ------------ | --------------------------- | --------------------------------------------- | ------------------------------------- |
| Scout        | repo tree                   | flow-surface list + agent scopes              | quick greps (human/agent)             |
| Inventory    | manifests, schemas, config  | components + zones (+ oddity notes)           | 1 analysis agent                      |
| Trace        | one flow hypothesis + scope | ordered steps w/ citations + snippets         | 1 agent per flow, in parallel         |
| Verify       | one traced flow             | corrected flow + corrections + confidence     | 1 _independent_ agent per flow        |
| Completeness | covered-flow list           | missed flows / dead routes / untouched tables | 1 critic agent (or checklist by hand) |
| Transform    | verified flows + inventory  | final JSON w/ layout + routes                 | deterministic script                  |
| Render       | flow document               | interactive page                              | index.html (generic)                  |

The trace→verify pairs run as a pipeline (each flow's verifier starts as soon
as its tracer finishes); the critic needs the full covered list so it runs last.

---

## 2. The flow document (JSON contract)

One JSON file per analyzed system. Everything the renderer shows comes from it.

```jsonc
{
  "app": "Taskly", // page title
  "subtitle": "web app · how data moves…", // optional; top-bar caption
  "generated": "Derived read-only from …", // provenance note (not rendered; keep it)
  "canvas": { "w": 1160, "h": 1240 }, // logical canvas size in px

  "zones": [
    // dashed grouping boxes (visual only)
    { "id": "user", "label": "END USERS / BROWSER", "x": 30, "y": 430, "w": 250, "h": 190 },
  ],

  "components": [
    // every box on the canvas
    {
      "id": "webhook-route", // stable id referenced by steps
      "label": "Stripe webhook handler", // bold name
      "sub": "app/api/stripe/webhook/route.ts", // small caption: REAL path/host/model
      "zone": "server", // zone id (metadata; position is explicit)
      "x": 380,
      "y": 780,
      "w": 260, // position; HEIGHT is measured at runtime
    },
  ],

  "flows": [
    {
      "id": "stripe-webhook",
      "section": "Payments", // sidebar grouping header
      "title": "Stripe payment webhook: order completion + confirmation email",
      "blurb": "1–2 sentences, user-facing.",
      "steps": [
        {
          "from": "stripe", // component id
          "to": "webhook-route", // component id
          "kind": "WEBHOOK", // edge taxonomy (colors + legend), see §5
          "title": "Stripe POSTs the event to /webhook/stripe",
          "body": "2–4 sentences naming the REAL endpoints, headers, tables, fields…",
          "code": "const sig = req.headers['stripe-signature'];", // short verbatim proof
          "sources": ["app/api/stripe/webhook/route.ts"], // repo-relative paths
          "route": [
            [300, 1088],
            [300, 817],
          ], // OPTIONAL: hand-routed corridor waypoints (§8)
        },
      ],
    },
  ],
}
```

Field rules that matter:

- **`components[].sub` must be real** — a file path, hostname, Prisma model,
  bucket name, queue binding. It is the reader's anchor into the codebase.
- **`steps[].from/to` reference component ids.** A step may be a self-loop
  (`from === to`) for meaningful in-process work (PDF rendering, HMAC check).
- **Steps are ordered as the data moves**, not as the code is organized.
- **`code` is proof, not decoration** — 1–4 lines that actually appear in the
  cited source (verifiers check this literally).
- **`route` is optional** — only for edges the default router would draw
  through other boxes (§8). Everything else auto-routes.

---

## 3. Component inventory

Goal: the **complete cast list** — every runtime component, datastore, and
external service — with stable ids, before any flow is traced.

**Where components come from (web-app edition):**

| Component type | Source of truth                                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------------- |
| Clients        | app entry points (`app/`, `pages/`, `src/`), platform config (static export? Pages? Expo?)                 |
| Server routes  | route trees (`app/api/**`, `pages/api/**`), RPC routers (tRPC/gRPC), worker entry (`wrangler.toml` `main`) |
| Datastores     | schema files (`schema.prisma`, `supabase/migrations/*.sql`), one component **per table/model**             |
| Buckets/queues | infra bindings (`wrangler.toml` queues, storage helpers, bucket-creation migrations)                       |
| Auth           | auth SDK setup (`@supabase/ssr`, Firebase config)                                                          |
| External SaaS  | outbound SDK/`fetch` call sites (Stripe, Resend, Anthropic, Maps)                                          |
| Schedulers     | cron routes + `vercel.json`/dashboard schedules                                                            |

**Rules:**

1. **Fix the id vocabulary up front** and give the same vocabulary to every
   tracing agent. Cross-agent consistency is what lets steps from different
   flows reference the same boxes. Allow agents to _add_ an id only when they
   discover a real component outside the vocabulary — then reconcile at
   transform time (tracing often surfaces extras — an OAuth callback route, a
   stray admin page).
2. **Tables are individual components.** Collapsing them loses the most
   interesting information (who writes what). Datastores that _no_ flow
   touches stay on the canvas — they render permanently dimmed, which is
   itself a finding (e.g. a schema-only table or outbox that no live flow
   reads or writes).
3. **Zones are trust/deployment boundaries**, not folders: Browser / Server /
   Data / External. For cloud: account, VPC, region, SaaS.
4. **Record oddities in a notes field** — they seed flow hypotheses (e.g.
   "one queue carries two different job types", "the model API key comes from
   an env var", "no vercel.json → cron must be dashboard-configured").

---

## 4. Flow discovery (deciding _what_ to trace)

A flow = one user-visible action or system behavior ("Sign in", "Pay for a
report", "Scheduled cleanup"). The set of flows is **enumerated, not
brainstormed** — walk every entry point and assign each to a flow:

1. **Every server route/procedure.** List them mechanically (grep the router,
   list the `route.ts` files, read the worker's `fetch()` dispatcher
   end-to-end). Each route belongs to exactly one flow, or is explicitly
   marked dead/minor.
2. **Every async consumer** — queue handlers, cron routes, outbox drains.
3. **Every inbound ingress** — webhooks and auth hooks (external system →
   your handler → state). These are their own flows; they are trust
   boundaries and usually contain the business-critical write.
4. **Every client-side escape hatch** — direct browser→DB reads (supabase-js
   - RLS), direct browser→bucket uploads, client-only SDKs (Maps, Stripe.js).
     These bypass the server and are easy to miss.
5. **Group into sidebar sections** by actor/theme: Account, User, Payments,
   Admin, Platform.

Each flow gets a **hypothesis paragraph**: expected path, the exact files to
read, and open questions ("PaymentIntent or Checkout Session? read the code").
Hypotheses are allowed to be wrong — a tracer returning "this doesn't exist"
(with evidence) is a valid result, and the verifier may relocate steps to a
different flow (e.g. discount-code steps that actually belong to a legacy
checkout, not the current one).

---

## 5. Tracing protocol (per flow)

Each flow is traced by one agent with a fixed contract:

**Hard rules (verbatim from the prompts):**

- READ-ONLY — never create/edit/delete any file in the target repo.
- Every step cites real repo-relative paths in `sources`; bodies use the
  actual endpoint/table/bucket/header names from the code — never invented.
- `code` is a short verbatim-ish snippet proving the hop (the fetch call, the
  `.from('table').insert`, the queue send).
- Steps ordered as the data actually moves; 3–9 steps per flow.
- If the hypothesized flow doesn't exist, return empty steps + explain.

**Edge-kind taxonomy** (colors + legend; extend per domain):

| kind     | meaning (web edition)                                      |
| -------- | ---------------------------------------------------------- |
| HTTPS    | browser→API call, or server→external REST                  |
| AUTH     | token issuance/verification hop                            |
| SQL      | table read/write (ORM or SQL)                              |
| QUEUE    | enqueue/dequeue, outbox, cron trigger                      |
| STORAGE  | object-storage upload/download                             |
| AI       | LLM/API-model call                                         |
| WEBHOOK  | external system calls INTO the app (ingress)               |
| INTERNAL | in-process transformation worth showing (PDF render, HMAC) |

Granularity guidance: a step is one _hop between components_ — auth
verification is its own step (it's a distinct trust decision), a DB write is
its own step, the enqueue and the dequeue are two steps. What varies is body
depth, not hop granularity.

**Output is schema-forced** (structured output with the JSON schema from §2's
`flows[]` entry), so results compose mechanically.

---

## 6. Adversarial verification (per flow)

Every traced flow goes to a **second, independent agent** prompted to _assume
the trace is wrong until proven otherwise_:

- Re-read **every** cited file (not a spot check).
- Confirm each step's `from/to/kind`; verify names are real; confirm the
  snippet actually appears (or replace with the real code).
- **Remove** steps the code doesn't support; **add** missing hops (auth
  checks, idempotency writes, transactions); fix ordering.
- Return the corrected flow + a `corrections` list + confidence (high/med/low).

This pass is where the document earns trust. The kinds of corrections it
typically produces:

- Kill a step built on **dead code** (a helper with zero callers repo-wide)
  and re-anchor it to the live write site.
- **Relocate** steps traced onto the wrong flow (right code, wrong flow).
- Add missed hops: an identity-resolution lookup, an ownership check before a
  write, an extra external-API round-trip.
- Surface a **security asymmetry** — one route enforces a resource-ownership
  check while a sibling route doesn't.
- Correct a wrong assumption ("these tables are schema-only" → they're live).

Practical note: aggregate verdicts by _majority/independence_ if you can
afford multiple verifiers; one strong verifier per flow is usually sufficient.

---

## 7. Completeness audit

After tracing, an independent pass answers "**what did nobody trace?**" using
the same mechanical enumerations as §4:

1. Every route/procedure ↔ covered-flow mapping; leftovers are either missing
   flows or explicitly dead (prove dead: zero callers / commented-out links).
2. Client-side network calls (auth `signOut`, polling `setInterval`,
   realtime subscriptions) not represented.
3. Datastores no flow touches (schema-only? or a missed writer?).
4. Schedulers with no matching flow.

If an agent isn't available for this, run it as a **grep checklist by hand** —
in practice it catches, in minutes, things like a missing sign-out step or an
orphaned discount-code path, and confirms the rest are dead code or already
annotated.

---

## 8. Layout & edge routing

The renderer does **no automatic graph layout** — positions live in the JSON.
This is deliberate: force-directed/rank layouts scatter related nodes and
reflow on every change; hand-assigned columns keep the "map" stable so users
build spatial memory. (We learned this the hard way: dagre-relayout scattered
one container's members across the whole diagram in an earlier prototype.)

**Layout recipe:**

- One column per zone, left→right in trust order: Browser → Server → Data,
  with External services along the bottom.
- Components in a zone stack vertically with even spacing (~85–120px pitch).
- **Heights are measured at runtime** (`offsetHeight`) — never hardcode them;
  route endpoints snap to measured boxes (below).
- Leave explicit **corridors** (vertical/horizontal gaps of ~60–120px between
  zone columns and above/below box stacks). All routing happens in corridors.

**Default router** (index.html): orthogonal elbow between box edges. Pick the
dominant axis (|dx| vs |dy|), leave from the facing side's midpoint, elbow at
the midpoint of the gap. Repeated edges between the same unordered pair get a
**lane offset** (±14px anchor, ±16px elbow) so they don't overlap. Self-loops
draw a small rectangle off the box's right edge, nested per lane.

**Corridor routes** (the `route` field): for pairs where the default elbow
would cross a box (typically: client → far column, external → mid column,
long verticals past a box stack), the JSON supplies **waypoints only** — the
renderer _snaps_ the first/last waypoint onto the nearest edge of the
source/target box using the measured geometry:

```
snapToBox(p, box):
  if p.x within box's x-range  → attach at (p.x, top|bottom)   // vertical entry
  if p.y within box's y-range  → attach at (left|right, p.y)   // horizontal entry
```

So a route like `[[300,1088],[300,817]]` means "go up corridor x=300"; the
attachment points adjust automatically if labels wrap and boxes grow. Routed
duplicates shift by `lane*10` px. **Author routes for ~15–20% of pairs; let
the router do the rest** (in practice only ~a dozen routed edges per repo).

Sanity-check visually: render, click through every flow, look for edges
crossing boxes; adjust corridor x/y constants. An automated check that
`steps == edges == badges` per flow catches unroutable/missing components.

---

## 9. The renderer contract (index.html)

Generic behaviors, all data-driven:

- **Manifest**: `atlases.json` lists `{id, label, file}` per repo; top-bar
  picker + `?repo=<id>` URL param select the document; title/subtitle come
  from the doc.
- **Canvas**: absolutely-positioned zone divs + component divs, one SVG layer
  for edges/arrowheads/numbered badges; the whole canvas scales down to fit
  the viewport width (`transform: scale`).
- **Interaction**: click a flow → uninvolved components dim, all step edges
  draw (inactive = faded kind-color, active = accent + marching-dash
  animation), numbered badge at each edge midpoint. Step through with
  prev/next, ←/→ keys, clicking a badge/edge/node, or clicking a step card.
- **Step cards**: number, `from → to`, colored kind tag, title, body, dark
  code block, source-path chips. Active card highlighted + scrolled into view.
- **Color schemes**: every color is a CSS variable; `:root` holds the default
  "Paper" set and `html[data-theme="stoa"]` holds the Stoa warm yellow/purple
  set (from Stoa's `feat/gui-color-update` palette — cream surfaces, plum ink,
  purple `--accent`, yellow `--accent-2`, dark-plum code card). Top-bar
  Paper/Stoa pills switch at runtime (persisted to `localStorage`, `?theme=`
  param override, pre-paint init script so there is no flash). Kind colors are
  shared across themes. Adding a scheme = one more `html[data-theme="…"]`
  variable block + one pill entry.
- **Extension points**: `KIND_COLOR` map (add kinds = add a CSS var + one
  entry), themes (a `[data-theme]` variable block), sections (any string), and
  the flow-document schema itself.

No build step, no dependencies; serve the folder statically
(`python3 -m http.server`) because the page `fetch`es the JSON.

---

## 10. Generalizing to other architectures (e.g. cloud)

The pipeline is domain-agnostic; what changes is the **vocabulary, the
sources of truth, and the kind taxonomy**. Mapping table:

| Concept (web edition)       | Cloud edition                                                                                                     |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Component inventory sources | IaC (Terraform state/HCL, CloudFormation, CDK, Pulumi), `serverless.yml`, K8s manifests, live control-plane APIs  |
| Component `sub` caption     | ARN / resource id / module path (`module.vpc.aws_nat_gateway.main`)                                               |
| Zones                       | Account → Region → VPC/subnet tier → SaaS; or prod/staging                                                        |
| Route/procedure enumeration | API Gateway routes, ALB listener rules, Lambda triggers, EventBridge rules, SQS/SNS subscriptions, cron schedules |
| Client-side escape hatches  | presigned-URL uploads, direct-to-DynamoDB SDK calls, CDN edge functions                                           |
| Ingress flows (webhooks)    | inbound integrations: SES receive, API GW webhooks, S3 event notifications from external writers                  |
| `sources` citations         | IaC file paths + resource addresses; runbook/console links                                                        |
| `code` snippets             | HCL/YAML resource blocks, IAM policy statements                                                                   |
| Edge kinds                  | keep HTTPS/QUEUE/STORAGE/AUTH; add e.g. `IAM` (assume-role), `DNS`, `PEERING`/`VPN`, `REPLICATION`, `DEPLOY`      |
| Adversarial verification    | verify against a second source: IaC ↔ live API (`aws … describe-*`) — disagreement is itself a finding (drift)    |
| Completeness audit          | resources in state that no flow touches; security groups no edge uses; dangling DNS                               |

Example cloud flow ("Deploy on git push"):

```jsonc
{
  "id": "deploy",
  "section": "Delivery",
  "title": "Deploy on git push",
  "steps": [
    {
      "from": "github",
      "to": "ci",
      "kind": "WEBHOOK",
      "title": "push event → CI",
      "sources": [".github/workflows/deploy.yml"],
    },
    {
      "from": "ci",
      "to": "ecr",
      "kind": "STORAGE",
      "title": "push image",
      "code": "docker push $ECR_REPO:$SHA",
      "sources": [".github/workflows/deploy.yml"],
    },
    {
      "from": "ci",
      "to": "iam",
      "kind": "AUTH",
      "title": "OIDC assume-role",
      "sources": ["infra/iam.tf"],
    },
    {
      "from": "ci",
      "to": "ecs",
      "kind": "DEPLOY",
      "title": "update service",
      "sources": ["infra/ecs.tf"],
    },
  ],
}
```

**Porting checklist:**

1. Define the component vocabulary + zones for the domain (§3 rules apply).
2. Enumerate the flow surface mechanically (§4 — triggers, routes, schedules).
3. Write per-flow hypotheses; run tracers with the hard rules + your kinds.
4. Run independent verifiers (ideally against a _second_ source of truth).
5. Run the completeness checklist.
6. Transform: sections + column layout + corridor routes.
7. Add kinds to `KIND_COLOR`/legend; add the doc to `atlases.json`. Done —
   index.html needs no other changes.

---

## 11. Known limitations & honest caveats

- **Layout is hand-authored.** ~20 coordinate assignments + a dozen corridor
  routes per repo (≈30 min). Auto-layout with stable columns is future work;
  don't adopt force-directed layouts without solving the scattering problem.
- **Point-in-time snapshot.** Nothing re-verifies the JSON against the code
  later; regenerate (or diff citations) after significant changes. Pairing
  this with drift detection (the Stoa model) is the natural next step.
- **Step granularity is judgment.** The taxonomy constrains kinds, not depth;
  two analysts may split hops differently. The verifier normalizes the worst
  of it.
- **Agent-based analysis can stall/limit.** Both completeness critics died on
  session limits; the checklist in §7 is designed to be runnable by hand
  precisely for this case (and it was — findings in the commit history).
- **Renderer assumes ≲30 components / ≲15 steps per flow.** Beyond that,
  group tables into an expandable datastore box (see the C4 work in
  `web/lib/architecture/c4.ts`) or split documents per subsystem.
