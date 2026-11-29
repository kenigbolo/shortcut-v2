# Shortcut v2 — M2 Bidding Design

**Date:** 2026-11-29
**Status:** Approved (2026-11-29)
**Owner:** kenigbolo
**Depends on:** M0 Foundation, M1 Marketplace Core (both complete)
**Related:** `docs/superpowers/specs/2026-11-14-shortcut-v2-design.md` (overall v2 design), `docs/deployment-decisions.md` (deployment choices kept for later)

## 1. Intent & why

M1 made Shortcut a listing board. The v2 goal is a decision engine with direct owner-to-owner dealing, and the original design puts reverse-auction bidding at M2: ship owners bid on cargo, cargo owners bid on available ship capacity, and a winning bid turns into a deal. M2 delivers that marketplace transaction loop, with live updates and a trustworthy, explainable auction close. It deliberately stops before messaging, ratings, and optimizer scoring.

## 2. Goals

- Both listing directions have an auction: cargo listings take bids from ship owners; ship-capacity listings take bids from cargo owners.
- Bidders can place, replace, and withdraw one bid per auction before its deadline.
- The lowest bid wins automatically when the auction expires; the winner and price are then revealed.
- The listing owner has a 48-hour window to reject the result with a reason; otherwise the deal is accepted automatically.
- Deal participants can mark a deal completed or cancel it before completion.
- Viewers see live bid-count, status, and winner changes without refreshing; private bid amounts stay private.
- Bidders can find their bids and deals from their existing workspace.
- Existing M0/M1 tests and contracts keep passing.

## 3. Non-goals

- No counter-offers (explicitly deferred to v2.1 in the v2 design).
- No broker bidding on behalf of clients in v2.0.
- No payments, escrow, settlement, invoices, or multi-currency.
- No messaging, ratings, or inbox (M3).
- No optimizer scores or match recommendations (M4).
- No partial-capacity allocation: a bid is for the whole listing.
- No email/push notifications; in-app state only.
- No new background service or Redis queue in this milestone.

## 4. Anti-goals

- A black-box winner selection that users cannot explain or verify.
- Leaking competitor bid amounts before the auction closes.
- Making brokers the default path instead of direct owner-to-owner deals.
- Duplicating cargo and ship bidding into two unrelated code paths that drift apart.

## 5. Constraints

- Follow existing patterns: NestJS modules, Prisma, class-validator DTOs, Pinia stores, Tailwind v4, Vitest + Playwright.
- Must keep M0/M1 contracts: `/cargos` and `/ships` responses remain compatible; additions are additive.
- Must run locally with the existing `docker compose` setup.
- Deployment target is the chosen Render + Neon setup in `docs/deployment-decisions.md`: no free background worker service, so expiry processing must live in the API process.
- Tests before commits; conventional commits.

## 6. Approaches considered

| # | Approach | Verdict |
|---|---|---|
| A | Four original tables (`Bid`/`ShipBid` + `Bidder`/`ShipBidder`), Socket.IO + Redis adapter, BullMQ worker | Faithful to the original design, but needs several new packages and a second long-running process that Render free cannot host. Too heavy for this stage. |
| B | Unified `Auction` + `Bid` tables, SSE for one-way live updates, idempotent in-process timer for expiry and the 48-hour window | **Chosen.** One code path for both directions, no new service, works with existing cookie auth, fits the free deployment. |
| C | Unified tables with short-interval polling instead of live events | Simplest, but fails the “live updates” goal and wastes free-tier bandwidth. Rejected. |

**Why B:** live bidding only needs server-to-client push; clients already send bids over REST. SSE covers that with no new transport library or sticky-session requirement. The in-process timer is safe on a single instance (the free deployment), and the transition SQL is written so a later move to BullMQ is additive.

## 7. Chosen flow

1. A cargo owner posts cargo (or a ship owner posts capacity) as in M1. An `Auction` is created in the same transaction, with `endsAt` = `arrivalDate` for cargo or `departureDate` for ships.
2. A counter-party opens the listing detail, sees a countdown and bid count, and submits a price with an optional note. Placing a bid again replaces the previous one; withdrawing marks it withdrawn. Both require the auction still to be open.
3. Bid amounts are visible only to the bidder and the listing owner. Everyone else sees a count. SSE broadcasts only count/status/winner summaries.
4. At `endsAt`, the timer closes the auction: the lowest active bid wins (ties broken by earliest `createdAt`), the auction records the winner, and a `Deal` is created with status `PROPOSED` and `acceptBy = now + 48 hours`. An SSE event reveals the winner and price.
5. The listing owner may reject within 48 hours with a reason. Rejection cancels the deal, marks the old auction `CANCELLED`, and creates a fresh `Auction` for the same listing with a 7-day window; prior bids become `EXPIRED` and bidders may bid again. Each round keeps its own auction and at most one deal.
6. If the owner does nothing, the timer sets the deal to `ACCEPTED` at `acceptBy`. Either participant may then mark it `COMPLETED` (unlocking ratings in M3) or cancel it before completion with a reason. Only the owner's rejection during `PROPOSED` reopens bidding; any other cancellation is terminal.

Listing status follows the deal, not the auction: `Cargo.status` / `Ship.status` stays `OPEN` while the auction is open and while a deal is `PROPOSED`, so public detail and winner reveal remain reachable. Status becomes `CLOSED` when a deal is accepted or completed, and `CANCELLED` if the owner deletes the listing. An owner's M1 `DELETE` before close cancels the auction and any deal. Editing `arrivalDate` / `departureDate` does **not** move `endsAt`; an owner who needs a different deadline cancels and reposts.

Text sketch of the bidder-facing detail panel:

```text
Cargo detail: Rotterdam → Hamburg
Status OPEN · Auction ends in 02:14:09 · 4 bids
[Your bid: $12,400 — edit | withdraw]     <- bidder only
[Place bid: USD [______] Note [______]]   <- eligible role only
Activity: bid placed · bid withdrawn · auction closed (live via SSE)
```

## 8. Domain model additions

### Auction
| Field | Type | Notes |
|---|---|---|
| id | cuid | PK |
| cargoId | String? | unique FK → Cargo, nullable |
| shipId | String? | unique FK → Ship, nullable |
| endsAt | DateTime | deadline, indexed |
| status | AuctionStatus | `OPEN`, `CLOSED`, `CANCELLED` |
| winnerBidId | String? | FK → Bid, set at close |
| createdAt / updatedAt | DateTime | |

Exactly one of `cargoId`/`shipId` must be set; enforced in the service and by a DB check in the migration if Prisma permits. A rejected auction is never reused: rejection closes that auction and starts a new round as a new row.

### Bid
| Field | Type | Notes |
|---|---|---|
| id | cuid | PK |
| auctionId | String | FK → Auction |
| bidderId | String | FK → User |
| price | Decimal(12,2) | USD, total for the whole listing, > 0 |
| note | String? | max 1000 chars |
| status | BidStatus | `ACTIVE`, `WITHDRAWN`, `EXPIRED` |
| createdAt / updatedAt | DateTime | |

Unique on `(auctionId, bidderId)`; placing again upserts and resets status to `ACTIVE`. A bid may only be active while the auction is `OPEN`.

### Deal
| Field | Type | Notes |
|---|---|---|
| id | cuid | PK |
| auctionId | String | unique FK → Auction |
| cargoId / shipId | String? | mirrored from the auction, one set |
| buyerId / sellerId | String | FKs → User; for cargo auctions buyer = winning ship owner, for ship auctions buyer = winning cargo owner |
| price | Decimal(12,2) | winning bid price |
| status | DealStatus | `PROPOSED`, `ACCEPTED`, `COMPLETED`, `CANCELLED` |
| rejectReason | String? | set on rejection/cancellation |
| acceptBy | DateTime | 48 hours after auction close |
| completedAt | DateTime? | |
| createdAt / updatedAt | DateTime | |

`Rating` (M3) will be unique on `(dealId, raterId)` and only allowed for `COMPLETED` deals. No `Rating` table in M2. A deal belongs to exactly one auction round, so the unique `auctionId` stays valid across rejections.

**Migration backfill:** create an `Auction` for every existing `OPEN` cargo and ship, with `endsAt = max(listing date, now + 7 days)` so past-dated demo listings remain biddable. The seed creates or refreshes auction rows idempotently alongside the listings it already seeds.

## 9. API design

All new endpoints are authenticated except the public auction summary and event stream.

- `GET /auctions/:id` — public summary: `id`, `status`, `endsAt`, `bidCount`; includes `winner` and `price` only after close. Listing owner additionally gets `bids` with amounts; an authenticated bidder gets `ownBid` with their own amount.
- `GET /auctions/:id/events` — SSE stream (`text/event-stream`): non-sensitive events `bid.count`, `auction.closed`, `deal.updated`. Uses existing auth guards with `OptionalJwtAuthGuard`; clients refetch private data over REST.
- `POST /auctions/:id/bids` — `SHIP_OWNER` for cargo auctions, `CARGO_OWNER` for ship auctions; body `{ price, note? }`; not the listing owner; auction must be `OPEN`.
- `PATCH /bids/:id` — bidder only, before close; `{ price?, note? }`.
- `DELETE /bids/:id` — bidder only, before close; status → `WITHDRAWN`.
- `GET /bids/mine` — authenticated; own bids across both auction types with status and listing summary.
- `GET /deals?participant=me` — authenticated; the participant's deals with `acceptBy` and listing summaries.
- `GET /deals/:id` — buyer or seller only.
- `PATCH /deals/:id/reject` — seller/listing owner only, while `PROPOSED`; `{ reason }` required; cancels deal and reopens auction.
- `PATCH /deals/:id/complete` — either participant, only when `ACCEPTED`.
- `PATCH /deals/:id/cancel` — either participant, before `COMPLETED`; `{ reason }` required.

Additive changes to M1 detail responses: `GET /cargos/:id` and `GET /ships/:id` include `auction: { id, status, endsAt, bidCount }`.

Validation: `price > 0`, `note <= 1000`, `reason` non-empty, bidder role matches the opposite side, bidder is not the listing owner, all mutations before the relevant deadline. Ownership failures return 403; missing/private resources return 404.

## 10. Closing and deal transitions

An idempotent timer in the API process runs every 30 seconds (`CLOSE_INTERVAL_MS`, default 30000) inside a Prisma transaction:

1. Select `Auction` rows `OPEN` with `endsAt <= now`; for each, find the lowest `ACTIVE` bid by `(price, createdAt)`, set `CLOSED` + `winnerBidId`, create `Deal` `PROPOSED` with `acceptBy = now + 48h`. If there are no active bids, close as `CANCELLED` with no deal.
2. Select `Deal` rows `PROPOSED` with `acceptBy <= now`; set `ACCEPTED`.

Each update is conditional on the current status, so repeated ticks are no-ops. The same tick applies the listing status transitions described in §7: listing stays `OPEN` through `PROPOSED`, moves to `CLOSED` on acceptance, and is `CANCELLED` only on owner deletion. If the app later runs multiple instances, replace this with a leader-elected job or BullMQ plus a DB lock; that is an additive change, not a redesign.

## 11. Web design

- Cargo/ship detail: auction status, countdown computed client-side from `endsAt`, bid count, bid form for the eligible opposite role, own bid editor, and an owner-only bid list.
- Activity feed on detail pages driven by SSE, with an `EventSource` reconnect and a REST refetch on error or `visibilitychange`. Events are ephemeral: no event table is added. On reconnect the feed is rebuilt from current auction/bid/deal state rather than replaying a persisted history.
- `/my-listings`: add a fourth area alongside My cargo/My ships for **My bids** and **Deals**; show bid status, deal status, accept-by countdown, and reject/complete/cancel actions.
- New stores: `stores/auction.ts`, `stores/bid.ts`, `stores/deal.ts`, following the existing cargo/ship store pattern.
- No new page is required for deal detail; deal actions live in the workspace with links back to the listing.

## 12. Testing strategy

- API e2e (supertest): bid create/replace/withdraw, role and self-bid denials, deadline enforcement, one-bid-per-user, lowest-bid wins including ties, no-bid cancellation, owner reject/fresh auction, 48h auto-accept, complete/cancel, listing status transitions, backfilled auctions, SSE event shapes, and private bid privacy.
- Timer logic: extract the transition function so unit tests can pass a fixed clock and assert idempotency.
- Web: Vitest for new stores/components; Playwright smoke covering “place bid → owner rejects → bidder re-bids” on the cargo side.
- Existing M0/M1 suites must stay green; run full unit, e2e, web, and build before commit.

## 13. Security

- Keep `httpOnly`/`Secure`/`SameSite=strict` cookies and the `CORS_ORIGIN` allow-list; no auth changes in M2.
- Apply per-user and per-IP throttling to `POST /auctions/:id/bids` to discourage bid spam; exact limits are a builder call, starting at 30/min per user.
- Never broadcast bid amounts over SSE before close; the owner and bidder get amounts only through guarded REST reads.
- The CSRF caveat in `docs/security.md` still applies once the Render same-site subdomains exist; revisit if `SameSite` is relaxed.

## 14. Deployment implications

Fits the chosen free setup: no extra process, no Redis, SSE over the existing HTTPS origin. The in-process timer only runs while the API container is awake; Render's idle spin-down can delay a close by up to the wake time, which is acceptable because all transitions are computed from stored deadlines and catch up on the next tick. If delays ever matter, keep the API warm or move the timer to a scheduled worker.

## 15. Decisions made here (builder calls)

- **Broker bidding:** not in M2. Consistent with M1's owner-only posting; brokers can browse only.
- **Currency:** USD, total price for the whole listing. No conversion or formatting configs.
- **Bid visibility:** amounts private until close; winner and price revealed to everyone at close.
- **Rejection:** the old auction is cancelled and a new auction row starts a 7-day round; old bids become `EXPIRED` and can be replaced.
- **Winner tie-break:** lowest price, then earliest bid.
- **Real-time:** SSE, not Socket.IO; no Redis adapter needed.
- **Listing status:** stays `OPEN` through a proposed deal, then `CLOSED` on acceptance; dates edits never move `endsAt`.
- **Rejection mechanics:** the old auction is cancelled and a new auction row begins the next round, preserving the one-deal-per-auction constraint.
- **Existing data:** migration backfills auctions for all OPEN listings with a fresh 7-day floor; seed refreshes them idempotently.
- **Other cancellations:** buyer cancellation or seller cancellation after acceptance is terminal; only the owner's proposed-stage rejection reopens bidding.
- **Read models:** add `GET /deals?participant=me` and an `ownBid` field on the auction summary; no extra page is needed.
- **Activity history:** ephemeral SSE events plus state-based rebuild on reconnect; no event table.

## 16. What is left to the builder

- Exact SSE implementation detail within NestJS (`@Sse()` vs a small custom Express stream) and client reconnect backoff.
- Throttle limits and whether to count writes per auction or per user.
- Whether to add a DB `CHECK` for the exclusive cargo/ship relation in the migration.
- Microcopy for countdowns, rejection reasons, and bid errors.
- Whether an explicit “accept early” action is added later; not in M2.
