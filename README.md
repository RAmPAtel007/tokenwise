# Tokenwise — AI Model Explorer & Cost Simulator

[![CI](https://github.com/RAmPAtel007/tokenwise/actions/workflows/ci.yml/badge.svg)](https://github.com/RAmPAtel007/tokenwise/actions/workflows/ci.yml)

**Live demo:** https://tokenwise-puce.vercel.app · **Repo:** https://github.com/RAmPAtel007/tokenwise

Pick the right AI model in seconds, not spreadsheets. Tokenwise turns raw model specs (per-million-token prices, context windows, capabilities) into **what you'd actually pay each month** for a real workload. Then it lets you filter, duel and simulate your way to a decision.

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · SQLite via libSQL (`@libsql/client`, Turso-compatible) · Zod · Vitest · Playwright + axe-core · GitHub Actions

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000
```

There is no other setup. On first request the app creates `data/tokenwise.db` and seeds it with 29 models from `src/data/models.seed.json`.

| Script | What it does |
|---|---|
| `npm run dev` | Start the app (creates and seeds the SQLite DB automatically) |
| `npm test` | 59 unit + API tests (filtering, cost precision, validation, moderation, budget mode, Smart Pick, routing, every endpoint) |
| `npm run e2e` | Production build + 17 Playwright browser tests, including an axe accessibility scan of every page (first run: `npx playwright install chromium`) |
| `npm run build && npm start` | Production build |
| `npm run typecheck` / `npm run lint` | TypeScript / ESLint |

Requires Node 20.9+. To reset the data, delete the `data/` folder.

---

## Features

### Core (from the brief)
- **Explorer:** search plus filters for capabilities, speed tier, providers, max blended price (log-scale slider) and minimum context; sort by price, context, intelligence, newest or name. Filtering runs **server-side** through `GET /api/models`.
- **Interactive monthly cost simulator** (`/simulate`): presets (Chatbot, Code Assistant, Document Summarizer, RAG Search, Autonomous Agent), log-scale sliders from 1M to 10B tokens, a prompt-cache hit rate, and required capabilities. Results are ranked live by `POST /api/estimate`, with an input / cached / output breakdown for every model.
- **Model Duel tray:** pin 2–3 models from anywhere into a sticky bottom bar. The `/duel` view shows price gaps as multiples ("9.9× the cheapest"), context windows **drawn to scale**, capability **gaps flagged**, and a verdict (cheapest, smartest, largest context).
- **Ctrl/Cmd + K command palette:** jump to any model, toggle filters, change sort, switch workloads, open pages, toggle theme, all from the keyboard.
- **URL state:** every filter, simulator workload and duel is in the URL. Reloads and shared links restore it exactly.
- **Suggest a model / report a price change drawer:**
  - client and server validation with the **same Zod schema**
  - field-level errors as you type
  - a **live JSON preview**, plus a before → after price diff with % change
  - saved to SQLite through `POST /api/submissions`
- **Polish:** responsive mobile layout, loading skeletons, an empty state with one-click reset, keyboard accessibility (visible focus rings, skip link, ARIA labels and states on controls, `?` for shortcuts), and light/dark themes with no flash on load.

### Advanced features (added on Day 2)
- **Moderation workflow** (`/submissions`): Pending, Accepted, Rejected and All tabs, with Accept and Reject buttons and an optional review note.
  - Accepting a **price change** updates the catalog. Accepting a **new model** adds it to the explorer.
  - Each acceptance runs in **one write transaction**: a status check, the catalog update and a price-history row. A submission can never be applied twice (the second attempt gets a `409`).
- **Price history.** Every model starts with its seed price, and each accepted report adds a point. The model page shows a step chart of input and output prices plus a change log linked to the report. Explorer rows show a **Price cut −25%** (or **Price up**) badge.
- **Budget mode** in the simulator. Enter a monthly budget and it picks the **most intelligent model that fits** (ties go to the cheaper one), shows headroom, and dims every over-budget option. It is also available via `POST /api/estimate` with `budgetUsd`.
- **Schema migrations.** A `meta.schema_version` table upgrades existing databases (a local file or Turso) in place, in a transaction.

### Advanced features (added on Day 3)
- **Smart Pick** (`/pick`): a transparent weighted decision matrix.
  - Set how much cost, intelligence, context and speed matter (0–5 each, or pick a profile such as *Best quality* or *Realtime chat*), then mark must-have capabilities.
  - Every model gets a **0–100 match score**. A stacked bar shows exactly how many points each priority contributed, and plain-language reasons explain it ("Cheapest option for your workload", "Trade-off: smaller context window").
  - Must-haves are hard filters; excluded models are listed with what they are missing. Cost is scored for *your* workload, not list price.
  - Also available as `POST /api/recommend`. No AI involved: it is plain, testable arithmetic.
- **Traffic Router** (`/router`): model the way real teams cut LLM bills.
  - Split requests across 2–3 tiers (for example 80% to a cheap model, 20% escalated to a frontier model). Moving one slider rebalances the others so shares always total 100%.
  - Shows the routed monthly bill, how traffic share compares with cost share, savings per month and year vs. sending everything to the strongest tier, and a traffic-weighted intelligence score.
  - Also available as `POST /api/route`.
- **CI and browser tests.**
  - GitHub Actions runs lint, types, unit tests and the production build on every push, then **Playwright end-to-end tests** against that build: search and URL state, the command palette, Smart Pick, the router, budget mode, the duel, and the full submit → moderate → price-history flow, plus a mobile run.
  - Every page is scanned with **axe-core** for WCAG 2 A/AA violations. This found low-contrast tertiary text, white-on-orange buttons and a nested-interactive chart, all now fixed (new `accent-text` / `accent-on-ink` tokens keep orange text at 4.5:1 or better in both themes).

### Extras
- **Workload-aware explorer.** The explorer's "Monthly" column prices every model for your chosen workload, and the same workload carries over to the simulator and duel.
- **Value map** (`/map`). A hand-drawn SVG scatter of intelligence vs. price with the **Pareto frontier**: models nothing else beats on both axes.
- **Submissions log** (`/submissions`). Everything submitted, read live from SQLite.
- **Animated numbers.** Costs animate to their new values instead of snapping, and the animation is skipped for users who prefer reduced motion.
- **Keyboard shortcuts.** `/` search, `S` suggest, `D` duel, `?` help.

---

## Design rationale

**An editorial, financial-paper look.** Model pricing is financial data, so the interface borrows from financial newspapers rather than a generic SaaS dashboard:
- warm off-white "paper" with near-black ink
- an **Instrument Serif** display face for headlines
- **JetBrains Mono** with tabular figures for every number, so columns line up
- one **signal-orange** accent, reserved for what matters: cost, the primary action, the value frontier

The dark theme is the same design inverted to "ink".

Other decisions:
- **Answer the real question first.** Per-million-token prices force mental maths, so every list leads with *monthly cost for your workload*, and the per-token price sits beside it as supporting detail.
- **One comparable number.** Input and output prices differ by 2–10×, so lists sort and filter on a **blended price** (3 input : 1 output, the industry convention), while the detail views show both raw prices.
- **Log scales where data spans orders of magnitude.** Prices range from $0.10 to $16 (a 128× spread) and context from 128K to 1M+. Linear bars would flatten most models to nothing.
- **Dense but calm.** Each Explorer row reads left to right as a decision: what it is, what it costs, how much it holds, how smart it is, what you'd pay. Bars give the shape at a glance and numbers give the detail.
- **Motion with meaning.** Rows rise in, numbers tween to their new values and the pin button pops. Nothing moves without telling you something changed, and reduced-motion is respected.
- **Never lose context.** Filtering keeps the previous results visible (dimmed) while new ones load, stale requests are cancelled, and spinners only appear if a response takes more than 120 ms.

---

## Architecture

```
Browser (React client components)
  │  fetch with AbortController          URL ⇄ state (history.replaceState)
  ▼
Route handlers  /api/models · /api/models/[id] · /api/estimate · /api/recommend · /api/route · /api/submissions
  │  validate(Zod schema)  →  pure logic (filter.ts, cost.ts, smart-pick.ts, router.ts)  →  repo.ts
  ▼
SQLite via libSQL: models (seeded from JSON) · submissions
  local file  ·  :memory: in tests  ·  Turso (hosted SQLite) in production
```

```
src/
  app/                 pages + API route handlers
  components/          UI (explorer/, shell/, duel, simulator, palette, drawer, value map)
  lib/
    types.ts           Model, Capability, SpeedTier
    schemas.ts         Zod schemas shared by client and server (+ URL parse/serialize)
    filter.ts          pure search / filter / sort
    cost.ts            integer-precise cost engine, workload presets, ranking, budget pick
    smart-pick.ts      weighted decision matrix with per-criterion contributions + reasons
    router.ts          split-traffic cost model, share rebalancing
    stores.ts          tiny localStorage stores (duel, workload, theme) via useSyncExternalStore
  server/
    db.ts              libSQL connection (local file / Turso / memory), schema, auto-seed
    repo.ts            data access, the only code that touches SQL
    http.ts            consistent JSON responses, validation, errors, rate limit
    moderation.ts      transactional accept/reject, ADMIN_TOKEN policy
  data/models.seed.json
tests/                 unit + API tests (Vitest, in-memory SQLite)
e2e/                   Playwright browser + axe accessibility tests
.github/workflows/     CI: lint → types → unit → build → e2e
```

### Key technical decisions
- **Exact money maths.**
  - Money is computed in **integer micro-dollars with `BigInt`** and rounded half-up once per line item.
  - Float maths would show `$0.30000000000000004`.
  - Multiplying tokens by micro-prices overflows 2⁵³ at billions of tokens.
  - Tests prove both cases.
- **One set of rules, two places.** `schemas.ts` is imported by the form (live errors) and the API (authoritative check). Database rules the client can't know run only on the server: the model exists, the price actually changed, the name isn't a duplicate.
- **Pure core, thin edges.** Filtering and costing are pure functions, unit-tested without a database or HTTP. Route handlers just validate, call the logic and serialize.
- **Server-rendered first paint, client-side updates.** The page renders initial results from the URL on the server, so a shared link opens with results already there. After that, the client calls the API and keeps the URL in sync with `history.replaceState`, so updates need no server re-render.
- **SQLite over a JSON file, through libSQL.** It gives real constraints (`CHECK`, foreign keys), atomic writes and indexes, with zero setup. The seed lives in reviewable JSON and loads in one atomic batch. libSQL means the same code runs against a local file, an in-memory DB for tests, or Turso (hosted SQLite) in production.
- **Consistent API errors.** Every error has the shape `{ error: { code, message, fields? } }`, with field-level messages and the right status: 404, 415, 422 or 429. A small per-IP rate limiter protects the one write endpoint.

---

## Deployment (Vercel)

Import the repo in Vercel. No settings are needed: Next.js is detected automatically.

- **Without extra settings (demo mode):** the app seeds a fresh SQLite copy in `/tmp` on each server instance. Browsing, filtering, the simulator and the duel all work fully. Submissions are validated and saved, but they are temporary, and the submissions page says so.
- **With Turso (persistent):** create a free database at [turso.tech](https://turso.tech), then add `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` as Vercel environment variables and redeploy. The tables are created and seeded on the first request, with no code change (see `.env.example`).

### Moderation access
The brief rules out user accounts, so moderation uses a shared secret instead of logins:
- **`ADMIN_TOKEN` set:** every review request must send it in the `x-admin-token` header. The UI asks for it once per browser session.
- **`ADMIN_TOKEN` not set:** moderation is open on local, test and demo storage, which is all disposable. It is refused on persistent Turso data.

## API

| Method & path | Purpose |
|---|---|
| `GET /api/models` | Search, filter and sort. Params: `q`, `caps` (csv), `providers`, `speed`, `maxPrice` (blended $/1M), `minContext`, `sort` (`price`, `context`, `intelligence`, `newest`, `name`), `order` |
| `GET /api/models/{id}` | Full specs, the monthly cost at each preset workload, and price history |
| `POST /api/estimate` | `{ inputTokens, outputTokens, cachedInputRatio?, requiredCapabilities?, budgetUsd?, limit? }` → models ranked by monthly cost, with an input/cached/output breakdown and a multiple of the cheapest |
| `POST /api/submissions` | `{ type: "price_change", modelId, newInputPrice, newOutputPrice, sourceUrl, note?, contactEmail? }` or `{ type: "new_model", name, provider, inputPrice, outputPrice, contextWindow, capabilities, sourceUrl, … }` → `201` with the stored record (and a price diff) |
| `GET /api/submissions` | Latest submissions |
| `POST /api/recommend` | Smart Pick. `{ weights: { cost, intelligence, context, speed } (0–5), requiredCapabilities?, workload, limit? }` → models ranked by a 0–100 match score with per-criterion contributions and reasons; `meta.excluded` lists models missing a must-have |
| `POST /api/route` | Traffic Router. `{ tiers: [{ modelId, share }] (1–3, shares total 100), workload }` → bill per tier, blended intelligence, and savings vs. all-strongest-tier |
| `PATCH /api/submissions/{id}` | `{ action: "accept" | "reject", note? }` → applies the change to the catalog in one transaction and returns what changed. `409` if already reviewed. Requires `x-admin-token` when `ADMIN_TOKEN` is set |

Example:

```bash
curl "http://localhost:3000/api/models?caps=reasoning,vision&maxPrice=1&sort=intelligence"
curl -X POST http://localhost:3000/api/estimate -H "Content-Type: application/json" \
  -d '{"inputTokens":40000000,"outputTokens":10000000,"cachedInputRatio":0.3,"requiredCapabilities":["vision"],"limit":5}'
```

## Data

The 29-model seed (15 providers) is a snapshot of real list prices, context windows and capabilities from the open [models.dev](https://models.dev) catalog. The intelligence scores are the Artificial Analysis Intelligence Index. The **speed tier** (fast / balanced / deep) is an editorial classification by model class, not a measured latency benchmark.

## What I'd refine next
- Measured latency and throughput per provider in place of the editorial speed tier.
- Email or webhook notifications when a model on your duel list changes price.
- Visual regression screenshots for the duel and value map.
- Let Smart Pick learn weights from a few "which would you choose?" comparisons.
