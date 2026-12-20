# Shortcut v2 — M2 Bidding + M3 Ratings + M3 Messaging + M4 Optimizer

Short-sea freight matching: cargo owners, ship owners and brokers share one market with transparent utilization and CO₂ scores.

This repository is at the **M2 bidding** milestone, plus **M3 slice 1 (ratings)**, **M3 slice 2 (messaging + inbox)**, and the **M4 optimizer slice**: on top of M0's auth, profiles and ports and M1's cargo and ship-capacity listings, owners and counter-parties can run a two-sided reverse auction and turn the winning bid into a deal. After a deal is completed, either participant can leave a one-time 1–5 rating for the other participant, and profiles show an aggregate rating (average and count) only. Authenticated users can start 1:1 conversations (from a profile or a deal), read an inbox with unread counts, and exchange messages in a conversation thread. Owners create, edit, view and cancel listings; everyone can browse and filter them; owners manage their own listings from `/my-listings` (now with **My bids** and **Deals** tabs). Detail pages show a live auction panel and on-demand optimizer match recommendations. Broker-posted listings, payments and document upload remain deferred.

## M2 bidding

- Every cargo and ship listing has an auction. Ship owners bid on cargo and cargo owners bid on ship capacity — only the opposite role may bid, and never on one's own listing. Before `endsAt` (arrival date for cargo, departure date for ships) a bidder can place, replace or withdraw their single bid. Amounts are sealed: other viewers see only a bid count; the winner and price are revealed at close.
- At `endsAt` the lowest `ACTIVE` bid wins (ties broken by earliest bid). A deal is created as `PROPOSED` with a **48-hour seller rejection window**: if the listing owner rejects with a reason, the deal becomes `CANCELLED`, that auction is cancelled, its bids expire and a fresh **7-day** auction opens for the same listing; if the owner stays silent, the deal auto-accepts (`ACCEPTED`). Either participant may then mark an accepted deal `COMPLETED` or cancel it before completion (`CANCELLED`); only rejection during `PROPOSED` reopens bidding. An auction with no active bids closes without a deal.
- Deal states are `PROPOSED` → `ACCEPTED` → `COMPLETED`, with `CANCELLED` for rejection or cancellation. Listings stay `OPEN` while an auction is open and while a deal is `PROPOSED`, then become `CLOSED` on acceptance.
- `GET /auctions/:id/events` streams SSE events (`bid.count`, `auction.closed`, `deal.updated`) so detail pages and the workspace update live without refreshing; private amounts are refetched over REST. Other new endpoints: `GET /auctions/:id`, `POST /auctions/:id/bids`, `PATCH`/`DELETE /bids/:id`, `GET /bids/mine`, `GET /deals?participant=me`, `GET /deals/:id` and `PATCH /deals/:id/{reject,complete,cancel}`.
- An idempotent in-process timer closes due auctions and auto-accepts due deals every `CLOSE_INTERVAL_MS` milliseconds (default `30000`, i.e. 30 seconds; configure it in `.env`). It is disabled when `NODE_ENV=test`, and every transition is derived from stored deadlines so a late tick safely catches up. No Redis, queue or extra worker process is required for M2 bidding (Redis 7 remains in the stack for existing features).

## M3 ratings (slice 1)

- After a deal reaches `COMPLETED`, either participant (buyer or seller) can submit one 1–5 rating for the other participant, with an optional comment. The ratee is derived server-side; duplicate ratings return 409 and non-participants cannot discover the deal via the rating endpoint (404). Only completed deals can be rated (400 otherwise).
- Deal responses now include additive `myRating` and `canRate` fields so the web can show a "Rate counterparty" action or the submitted rating state. New endpoint: `POST /deals/:id/ratings`.
- Public and own profiles expose an aggregate-only rating (`rating: { average, count }`, average rounded to one decimal, `null` when no ratings). Individual rating comments are stored but not shown publicly in this slice.

## M3 messaging + inbox (slice 2)

- Authenticated users can start a 1:1 conversation with another user (from a public profile or from a deal they participate in). Conversations are unique per participant pair; creating an existing pair returns it (get-or-create). Self-conversations are rejected (400) and non-participants cannot read/send in a conversation (404).
- The inbox lists the caller's conversations with the other participant, last message, last message time, and unread count. Opening a conversation marks the other participant's messages as read. Message body is trimmed and limited to 1–2000 characters.
- New endpoints: `POST /conversations`, `GET /conversations` (inbox), `GET /conversations/:id/messages`, `POST /conversations/:id/messages`, `POST /conversations/:id/read`.
- REST-only: no Socket.IO, no Redis pub/sub, no worker/queue. Messages are never exposed on public endpoints.

## M4 optimizer (slice)

- On-demand match recommendations only: no Redis, no BullMQ, no worker, no Socket.IO. The optimizer is a stateless FastAPI service (`apps/optimizer`) exposing `GET /health`, `POST /v1/score` and `POST /v1/score/batch`.
- Nest API computes top matches on request via `GET /cargos/:id/matches` and `GET /ships/:id/matches` (optional `refresh=1|true` to force recompute). Responses are `{ cargo|ship, score: ScoreResult|null }[]` ranked best-first (utilization desc, ballast asc, confidence desc). If the optimizer is unavailable or errors, the API falls back to candidates with `score: null` (the web shows "Score pending").
- Match visibility follows listing visibility: `OPEN` listings are public; `CLOSED`/`CANCELLED` listing matches return 404 to non-owners/non-admins (same as detail).
- Scores may be persisted as `MatchScore` rows (additive) keyed by the cargo/ship pair, with `ballastNm` mapped to the Prisma `ballastAvoided` field. Auth and existing endpoints are unchanged.

## Stack

- **API:** NestJS 12 + Prisma 6 + PostgreSQL 16 + Redis 7 (Node 20)
- **Web:** Vue 3 + TypeScript + Vite + Tailwind v4 + Pinia + Vue Router
- **Optimizer:** FastAPI (Python 3.9+) — stateless scoring service, on-demand only
- **Auth:** JWT in httpOnly, SameSite=strict cookies, bcrypt (cost 12), refresh-token rotation with reuse detection

## M1 API

This README and [`docs/superpowers/specs/2026-11-29-shortcut-v2-m2-bidding-design.md`](docs/superpowers/specs/2026-11-29-shortcut-v2-m2-bidding-design.md) (which supersedes the [M1 design](docs/superpowers/specs/2026-11-16-shortcut-v2-m1-marketplace-design.md)) are the API documentation; there is no Swagger/OpenAPI in M2.

- `GET /cargos` and `GET /ships` — public, paginated (`{ data, total, page, limit }`). Filters: `presentPort`, `destinationPort`, `type`, date range (`fromDate`/`toDate`), `status` (default `OPEN`), plus `minWeight`/`maxWeight` for cargos and `minSpace`/`maxSpace` for ships. `owner=me` returns the caller's listings and requires auth.
- `GET /cargos/:id` and `GET /ships/:id` — public detail (includes `ownerId` so the UI can detect the owner, plus an additive `auction: { id, status, endsAt, bidCount }` summary used by the live panel).
- `POST /cargos` (CARGO_OWNER) and `POST /ships` (SHIP_OWNER), plus `PATCH /:id` and `DELETE /:id` on both resources — authenticated, role-gated and owner-only. `DELETE` soft-cancels (`status=CANCELLED`) and is idempotent.
- Public browse only exposes `OPEN` listings; `CLOSED`/`CANCELLED` listings return 404 to anyone except their owner or an admin. Use `owner=me` to see your own non-OPEN listings.
- `GET /ports` — public port list (bare array, pagination supported; M0-compatible).

## Web routes

- `/cargos`, `/ships` — browse with filter bar and pagination
- `/cargos/:id`, `/ships/:id` — detail with a live auction panel (countdown, bid count, bid form/editor, SSE activity feed)
- `/cargos/new`, `/ships/new` — role-gated create forms
- `/cargos/:id/edit`, `/ships/:id/edit` — owner-only edit
- `/my-listings` — signed-in owner's cargos and ships, plus **My bids** and **Deals** tabs with reject/complete/cancel actions
- `/inbox` — signed-in inbox (conversations, last message, unread count)
- `/conversations/:id` — signed-in 1:1 conversation thread (send/read)
- M0 routes remain: `/`, `/ports`, `/profile`, `/u/:id`, `/login`, `/register` (profile/deal views include message entry points)

## Quick start — local dev

```bash
# 1. infra
docker compose up -d db redis        # db on :5432 (set DB_PORT if it conflicts)

# 2. api
# No apps/api/.env.example exists; copy the root example and adjust the host:
cp .env.example apps/api/.env
cd apps/api
DATABASE_URL=postgresql://shortcut:shortcut@localhost:5432/shortcut \
  JWT_ACCESS_SECRET=dev-access JWT_REFRESH_SECRET=dev-refresh \
  npm run prisma:migrate
npm run start:dev

# 3. web (new terminal)
cd apps/web && npm run dev

# 4. optimizer (new terminal, optional — API falls back to score:null without it)
cd apps/optimizer
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
uvicorn app.main:app --reload --port 8000
# API uses OPTIMIZER_URL (default http://localhost:8000)
```

Open http://localhost:5173.

## Full stack via Docker

```bash
cp .env.example .env   # required — set JWT secrets before booting the API
docker compose up --build
```

- db `:5432` · redis `:6379` · api `:3000` · web `:5173` · optimizer `:8000`
- Migrations + seed (24 European short-sea ports, demo users and listings) run automatically on API boot.

Port conflicts (e.g. another Postgres on 5432):

```bash
DB_PORT=5433 API_PORT=3100 WEB_PORT=5273 VITE_API_URL=http://localhost:3100 CORS_ORIGIN=http://localhost:5273 docker compose up --build
```

## Demo data

Seeded on API boot, with 24 ports, 3 OPEN cargos and 3 OPEN ships:

| Role | Email | Password |
| --- | --- | --- |
| Cargo owner | `cargo-demo@shortcut.test` | `DemoPass1!` |
| Ship owner | `ship-demo@shortcut.test` | `DemoPass1!` |

Log in as either user and visit `/my-listings` to manage their three listings.

## Tests

```bash
npm test                              # all workspace unit suites (10 API + 254 web)
npm run test --workspace apps/api     # unit (10) — requires a live Postgres *_test DB + JWT env vars
npm run test:e2e --workspace apps/api # e2e (209) — same env; covers M0–M2 specs
npm run test --workspace apps/web     # unit (254)
npm run build --workspace apps/web    # type-check + production build
cd apps/web && npm run test:e2e       # 3 Playwright smoke specs, needs a running stack
```

CI runs API build/unit/e2e, web unit/build, and optimizer pytest on every push or PR. The smoke job starts the Compose stack and runs every spec in `apps/web/e2e/` (generic, cargo and bidding smoke).

## Environment

See the root `.env.example`; copy it to `apps/api/.env` for local API runs as shown above. Never commit `.env`.

## Layout

```
apps/
  api/         NestJS + Prisma
  optimizer/   FastAPI scoring service
  web/         Vue 3 SPA
```

## License

Proprietary; see repository owner for licensing terms.
