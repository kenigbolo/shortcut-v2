# Shortcut v2 — Design

**Date:** 2026-11-14
**Status:** Draft for approval
**Owner:** kenigbolo
**Source:** modernization of `github.com/kenigbolo/shortcut` (Rails 6 marketplace)

## 1. Intent & why

Shortcut v1 was a Rails 6 marketplace connecting cargo owners and ship owners for short-sea bulk/general-cargo shipping. It delivered matching + reverse-auction bidding but never delivered the "route and production optimization" its own README promised. The industry problem it targeted is still live and arguably worse: short-sea/bulk operators sail 40–60% empty on average, fixing is done by email/phone across ~15 intermediaries, and there is no shared market view. EU ETS / FuelEU Maritime (2024+) have added emissions as a real cost line.

**v2 goal:** turn Shortcut from a listing board into a **decision engine** that matches cargo to ships while optimizing utilization and emissions, and reduces the intermediary chain through verified, direct owner-to-owner dealing. Ship a credible, modern, containerized v2 rather than a rewrite-for-rewrite's-sake.

## 2. Goals

- Two-sided (three-sided) marketplace: Cargo Owners, Ship Owners, Brokers/Forwarders.
- Cargo↔ship matching with **utilization score** (% fill, ballast/empty sailing avoided) and **emissions estimate** (CO₂ per tonne-mile, suggested speed profile).
- Reverse-auction bidding on both cargo and ship-space listings, with live updates.
- Verified counterparties + ratings + transparent market data (inbox/messaging, profiles).
- Modern, responsive web UX (Vue 3 SPA).
- Auth that is actually secure (bcrypt, JWT, RBAC).
- Containerized dev/prod (Docker Compose), CI, tests.
- API-first so a mobile/3rd-party client is possible later.

## 3. Non-goals (v2)

- No full TMS/ERP. No vessel tracking AIS integration beyond manual position entry. No payments/escrow/settlement. No blockchain/smart contracts. No mobile native apps. No deep-sea/containerized freight (short-sea bulk/general cargo only). No ML price prediction in v1 of v2.

## 4. Anti-goals (what would make this a failure)

- Shipping a prettier v1 (matching only) without the optimization layer — that's just competing with Shipnext on their turf.
- Brokers becoming the default path so owners never deal directly.
- Optimization scores that are untrustworthy or unexplainable (black-box numbers users ignore).
- Re-introducing v1's security holes (plaintext password comparison, SQL injection, no validation).

## 5. Constraints

- Solo/small-team friendly: prefer boring, well-documented tech; avoid exotic infra.
- Short-sea bulk/general cargo domain; ports are a controlled vocabulary (seeded `ports` table).
- Must run locally via Docker Compose with a single command.
- Backward compat not required (v1 data is dev-only; no production users to migrate). Schema can be redesigned.

## 6. Approaches considered

| # | Approach | Verdict |
|---|----------|---------|
| A | Rails API + Vue 3 SPA | Fastest to ship; rejected only because user prefers TS/Node and optimization-in-Python split |
| B | Vue 3 + Node (NestJS) + Postgres | **Chosen for core API** |
| C | Vue 3 + Python (FastAPI) backend | Optimization-native but rebuilds too much marketplace plumbing |
| Hybrid | B core + Python optimizer service | **Chosen overall** — best of B and C |

**Why B + Python optimizer:** marketplace plumbing (auth, roles, bidding, messaging, ratings) is where NestJS/TS shines and ships fast; optimization (routing, emissions, OR-Tools) is where Python shines. Keeping them as separate services with a clean HTTP contract avoids forcing either language to do the other's job, and lets the optimizer scale independently.

## 7. Chosen architecture

```
┌──────────────┐     REST + WS      ┌────────────────────┐
│  Vue 3 SPA   │ ◄────────────────► │  NestJS Core API   │
│  (Vite)      │                    │  (TS, Prisma)      │
└──────────────┘                    └────────┬───────────┘
                                            │ internal HTTP
                                            ▼
                                   ┌────────────────────┐
                                   │  FastAPI Optimizer │
                                   │  (Python, OR-Tools)│
                                   └────────────────────┘
                                            │
┌────────┐  ┌───────┐  ┌──────────┐         │
│Postgres│  │ Redis │  │  Worker  │◄────────┘ (async re-scoring)
└────────┘  └───────┘  └──────────┘
```

**Services (Docker Compose):** `web` (nginx serving SPA), `api` (NestJS), `optimizer` (FastAPI), `db` (Postgres), `redis`, `worker` (BullMQ consumer). Optional `minio` for docs.

**Real-time:** Socket.io (NestJS gateway) with Redis adapter for horizontal scale. Events: bid placed/updated, inbox message, match score ready.

**Async jobs:** BullMQ on Redis — notifications, re-scoring listings, digest emails, rating aggregation.

## 8. Roles & permissions (RBAC)

- `CARGO_OWNER`, `SHIP_OWNER`, `BROKER`, `ADMIN`.
- A user has one primary role (v2; multi-role accounts deferred).
- Brokers can act on behalf of either side (with consent/audit log) but direct owner-to-owner deals are the recommended, higher-scored path.
- ADMIN: moderation, port/vocabulary management, dispute handling.

## 9. Domain model (core entities)

- `User` (id, email, username, password_hash, role, profile fields, company, verified flag, timestamps)
- `CargoOwnerProfile` / `ShipOwnerProfile` / `BrokerProfile` (1:1 with User)
- `Cargo` (owner, weight, volume, density, type, present_port, destination_port, arrival_date, status, description)
- `Ship` (owner, gross_tonne, dead_weight, imo, type, present_port, destination_port, departure_date)
- `Bid` (cargo, description, price, winner, end_date) — cargo auction
- `Bidder` (bid, user, offered_price, created_at)
- `ShipBid` (ship, available_space, price, winner, departure_date)
- `ShipBidder` (ship_bid, user, offered_price)
- `Message` (from_user, to_user, subject, content, read_at)
- `Rating` (target_user, rater, score, comment)
- `Port` (name, country, lat, lon) — controlled vocabulary
- `MatchScore` (cargo, ship, utilization, co2_per_tonne_mile, ballast_km, suggested_speed_knots, computed_at) — cached optimizer output
- `Deal` (cargo, ship, buyer, seller, broker?, agreed_price, status, created_at, completed_at) — created on auction close
- `AuditLog` (actor, action, target, metadata)

Notes vs v1: passwords hashed with bcrypt; FKs and indexes; soft-delete where sensible; `winner` is a user FK not a username string; prices are `decimal`.

## 10. Key flows

**A. Post cargo** → owner creates Cargo → Bid auto-created (end_date = arrival_date) → optimizer scores against existing ships → listing appears with match scores.

**B. Place bid (cargo auction)** → ship owner submits price → if lower than current, update winner → WS broadcast → countdown to end_date → on close, winner notified.

**C. Post ship capacity** → owner creates ShipBid → cargo owners bid (lowest wins) → same pattern.

**D. Direct match recommendation** → on any listing view, show top-3 counterparties ranked by utilization + emissions + price, labeled "direct" vs "via broker".

**E. Messaging** → user initiates from a profile/listing → thread → inbox with unread counts, read receipts.

**F. Rating** → after a completed deal, either party rates the other (1–5 + comment), aggregated into profile score.

## 11. Optimizer contract (internal)

`POST /score`
Request: `{ cargo: {...}, ship: {...} }`
Response: `{ utilization_pct, ballast_avoided_teu_or_t, co2_kg_per_tonne_mile, suggested_speed_knots, confidence, explanation }`

- Stateless; no DB access. NestJS persists results.
- Explainability required: `explanation` is a short human-readable string ("Filling 78% of deadweight avoids ~120 nm ballast").
- Versioned (`/v1/score`); contract tested in CI with golden fixtures.
- Fallback: if optimizer is down, listing still works with score = null + "score pending".

## 12. Visual & UX direction (binding)

The app must feel **modern and sleek**, not a Bootstrap-era admin panel:

- **Design language:** clean, spacious, high-contrast; a calm maritime palette (deep navy/ink, sea-teal accent, warm sand neutrals) with a light default and a polished dark mode.
- **Type & spacing:** one modern geometric/grotesk UI face (e.g. Inter or Geist), clear hierarchy, generous whitespace, 8px spacing scale, consistent radii (12–16px) and soft shadows.
- **Components:** shadcn-vue (or equivalent headless primitives) styled with Tailwind; no raw Bootstrap/jQuery. Accessible focus states, keyboard nav, reduced-motion support.
- **Motion:** purposeful micro-interactions only (page/route transitions, bid updates, score reveals); 150–250ms easing; never gratuitous.
- **Data viz:** utilization and CO₂ scores rendered as clear, legible gauges/bars with plain-language explanations — not decorative.
- **Responsive:** mobile-first; usable at 360px; touch targets ≥ 44px.
- **Quality bar:** Lighthouse ≥ 90 for accessibility/best practices, no layout shift, skeleton loading states instead of spinners where sensible.

## 13. Security

- bcrypt (cost ≥ 12) for passwords; never compare digests.
- JWT access (short TTL) + refresh tokens (rotated, stored hashed).
- RBAC guards on every route; ownership checks (users can only mutate their own resources).
- Parameterized queries via Prisma (no string interpolation).
- Input validation: DTOs + class-validator (NestJS), Pydantic (FastAPI).
- Rate limiting, CORS allowlist, helmet, secure cookies where used, CSRF for cookie flows.
- Secrets via env; no secrets in repo; `.env.example` committed.

## 14. Testing strategy

- NestJS: unit (services) + integration (Prisma test DB) + e2e (supertest). Jest.
- FastAPI: pytest with golden fixtures for scoring.
- Frontend: Vitest + Vue Test Utils; Playwright for critical flows (register, post cargo, bid, message).
- CI: GitHub Actions (lint, typecheck, test, build, docker build). Replaces Travis.

## 15. Deployment

- Docker Compose for dev; production via Compose on a VPS initially (or Fly.io/Render). Kubernetes explicitly out of scope for v2.
- Migrations run on container start (Prisma migrate deploy).
- Backups: nightly pg_dump to object storage.
- Observability: structured logs (pino), basic metrics endpoint; Sentry optional.

## 16. Milestones (suggested order)

1. **M0 — Foundation:** repo scaffold (monorepo), Docker Compose, CI, lint/typecheck, auth (register/login/JWT/RBAC), user profiles.
2. **M1 — Marketplace core:** ports, cargos, ships, listings UI, filters.
3. **M2 — Bidding:** cargo + ship-bid auctions, live WS updates, countdowns, winner selection.
4. **M3 — Messaging + ratings + inbox.**
5. **M4 — Optimizer service:** contract, scoring, surfaced on listings + match recommendations.
6. **M5 — Trust/verification, admin, polish, perf, security review, launch.**

## 17. Decisions resolved (from builder check)

- **Deal lifecycle:** new `Deal` entity with statuses `proposed → accepted → completed/cancelled`, created when an auction closes with a winner. Ratings eligible only on `completed`. Cargo/ship status transitions keyed off Deal.
- **Auction close:** auto-finalize lowest bidder at expiry; listing owner has a 48h window to reject (with reason) before it becomes a `Deal`; rejection reopens the listing. No counter-offers in v2.0 (deferred to v2.1).
- **Optimizer batch contract:** add `POST /score/batch` (one listing + N candidates → ranked). Ports carry lat/lon in the request; optimizer stays stateless. `Port` table keeps lat/lon as source.
- **Verification/KYC:** email verification + company profile in v2.0; document upload (MinIO) + admin review in v2.1.
- **Auth token transport:** httpOnly, Secure, SameSite cookies + CSRF tokens.
- **Rating cardinality:** one rating per `Deal` per rater (unique on deal+rater), no re-rating; aggregated into profile score.

## 18. What's left to the builder (decisions deferred)

- Exact optimizer heuristics/weights (start simple: fill % + distance-based ballast + speed-fuel curve; refine with data).
- Whether brokers can bid on behalf of clients in v2.0 or v2.1.
- Notification channels (email vs in-app vs both) and provider.
- Whether to support multi-currency or single currency (USD) initially.
- Frontend component library choice (shadcn-vue vs PrimeVue).

## 19. Open questions for approval

1. Confirm B + Python-optimizer hybrid with NestJS (vs Fastify) — **decided: NestJS.**
2. Confirm three roles including Broker — **decided: yes.**
3. Confirm v2 leads with utilization + emissions value prop — **decided: yes.**
4. Confirm milestone order above — **decided: proceed as documented.**
5. Confirm decisions in §16 — **decided: proceed with recommendations.**

---

*Next step after approval: invoke writing-plans to produce the implementation plan (M0 first).*