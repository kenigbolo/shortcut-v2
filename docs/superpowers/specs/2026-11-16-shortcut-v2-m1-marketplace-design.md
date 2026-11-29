# Shortcut v2 — M1 Marketplace Core Design

**Date:** 2026-11-16
**Status:** Draft for approval
**Owner:** kenigbolo
**Depends on:** M0 Foundation (complete)

## 1. Intent & why

M0 delivered auth, profiles, ports, and a modern web shell. M1 turns that into a usable two-sided marketplace: cargo owners can post cargo, ship owners can post available capacity, and both sides can browse and filter listings. No bidding, matching, or messaging yet — just listings and discovery, with a placeholder slot so the optimizer (M4) can plug in later.

## 2. Goals

- Cargo owners create, edit, view, delete cargo listings.
- Ship owners create, edit, view, delete ship-capacity listings.
- Both sides browse all listings with filters (port, type, weight range, date range, status) and pagination.
- Listings display origin/destination ports, dates, weight/volume, type, status, and a "score pending" placeholder.
- Owners see and manage their own listings.
- Modern, responsive UI consistent with M0 design language.
- API-first: all endpoints documented and testable via supertest.

## 3. Non-goals (M1)

- No bidding/auctions (M2).
- No messaging or ratings (M3).
- No optimizer scoring (M4) — placeholder only.
- No broker-posted listings (deferred to later).
- No payments, tracking, or document upload.
- No real-time/WebSocket updates (M2).

## 4. Anti-goals

- Shipping a generic "listing" abstraction that forces cargo and ship into the same shape.
- Exposing internal IDs or owner PII on public listing views.
- Breaking the M0 auth/profile/port contracts.

## 5. Constraints

- Solo/small-team friendly: boring, well-documented tech.
- Must run locally via Docker Compose with a single command.
- API-first (REST); Prisma for DB access.
- Follow existing patterns: NestJS modules, Vue 3 + Pinia, Tailwind v4, class-validator DTOs.
- Must not break existing M0 tests (94 unit + 1 Playwright smoke).

## 6. Approaches considered

| # | Approach | Verdict |
|---|----------|---------|
| A | Shared "listing" table with type discriminator | Rejected — cargo and ship have different fields/lifecycles; premature abstraction |
| B | Separate Cargo and Ship modules (mirroring ports/users) | **Chosen** — clear ownership, follows existing patterns |
| C | Generic CRUD generator | Rejected — over-engineering for two entity types |

## 7. Domain model additions

### Cargo
| Field | Type | Notes |
|-------|------|-------|
| id | cuid | PK |
| ownerId | FK → User | cargo owner (or broker in later milestone) |
| weight | Decimal | tonnes |
| volume | Decimal? | m³ (optional) |
| density | Decimal? | kg/m³ (optional, derived) |
| type | CargoType enum | BULK, GENERAL_CARGO, CONTAINER, LIQUID, OTHER |
| presentPortId | FK → Port | origin |
| destinationPortId | FK → Port | destination |
| arrivalDate | DateTime | expected arrival at destination |
| status | CargoStatus enum | OPEN, CLOSED, CANCELLED |
| description | String? | free text |
| createdAt / updatedAt | DateTime | |

### Ship
| Field | Type | Notes |
|-------|------|-------|
| id | cuid | PK |
| ownerId | FK → User | ship owner (or broker) |
| grossTonne | Decimal | GT |
| deadWeight | Decimal | DWT |
| imo | String? | IMO number (optional) |
| type | ShipType enum | BULK_CARRIER, GENERAL_CARGO, CONTAINER, TANKER, OTHER |
| presentPortId | FK → Port | current position |
| destinationPortId | FK → Port? | planned destination (optional) |
| departureDate | DateTime | expected departure |
| availableSpace | Decimal | available deadweight tonnes |
| price | Decimal? | asking price (optional) |
| status | ShipStatus enum | OPEN, CLOSED, CANCELLED |
| createdAt / updatedAt | DateTime | |

### MatchScore (placeholder)
| Field | Type | Notes |
|-------|------|-------|
| id | cuid | PK |
| cargoId | FK → Cargo | |
| shipId | FK → Ship | |
| utilizationPct | Float? | null until optimizer runs |
| co2KgPerTonneMile | Float? | null until optimizer runs |
| ballastAvoided | Float? | null |
| suggestedSpeedKnots | Float? | null |
| confidence | Float? | null |
| explanation | String? | null |
| computedAt | DateTime? | null |
| createdAt | DateTime | |

Bid/ShipBid tables are **deferred to M2** (no bidding logic in M1).

## 8. API design

### Cargo endpoints
- `POST /cargos` — auth (CARGO_OWNER or BROKER), creates cargo with present/destination ports
- `GET /cargos` — public, filters: presentPort, destinationPort, type, minWeight, maxWeight, fromDate, toDate, status (default OPEN), pagination (page/limit)
- `GET /cargos/:id` — public, full detail with owner username + ports
- `PATCH /cargos/:id` — auth, owner only, partial update
- `DELETE /cargos/:id` — auth, owner only, sets status to CANCELLED (soft delete)

### Ship endpoints
- `POST /ships` — auth (SHIP_OWNER or BROKER), creates ship capacity
- `GET /ships` — public, filters: presentPort, destinationPort, type, minSpace, maxSpace, fromDate, toDate, status (default OPEN), pagination
- `GET /ships/:id` — public, full detail
- `PATCH /ships/:id` — auth, owner only
- `DELETE /ships/:id` — auth, owner only, sets status to CANCELLED

### Filter DTOs
Reuse the `toInt` transform pattern from ports. Add `@IsEnum` for type/status. Port filters accept port ID or name.

### Ownership
Every mutation checks `resource.ownerId === user.id` (or BROKER acting on own). Non-owners get 403.

### Validation
- weight/space > 0, dates in future (or at least not past), port IDs must exist.
- Description max 2000 chars.

## 9. Web design

### New views
- `/cargos` — browse cargo listings with filter bar + pagination
- `/cargos/:id` — cargo detail (ports, dates, weight, type, description, placeholder score)
- `/cargos/new` — create cargo form (cargo owners only, gated)
- `/cargos/:id/edit` — edit cargo (owner only)
- `/ships` — browse ship capacity listings with filters
- `/ships/:id` — ship detail
- `/ships/new` — create ship form (ship owners only)
- `/ships/:id/edit` — edit ship (owner only)
- `/my-listings` — owner's own cargos + ships

### Components
- `ListingCard` — reusable card for cargo/ship summary
- `FilterBar` — port selects, type select, weight range, date range, status
- `PortSelect` — dropdown of ports (reuse CountrySelect pattern)
- `StatusBadge` — open/closed/cancelled pill
- `ScorePending` — placeholder for match score ("Score pending — optimizer coming soon")

### Stores
- `stores/cargo.ts` — fetch list/detail, create, update, delete, filters
- `stores/ship.ts` — same pattern

### Navigation
- Header nav: "Cargos", "Ships", "Post cargo" (cargo owners), "Post capacity" (ship owners), "My listings"

## 10. Key flows

**A. Post cargo:** cargo owner → `/cargos/new` → fill form → POST /cargos → redirect to detail → listing appears in browse.

**B. Browse cargos:** any user → `/cargos` → filters + pagination → click card → detail.

**C. Edit cargo:** owner → detail → "Edit" → PATCH → redirect to detail.

**D. Cancel listing:** owner → detail → "Cancel" → DELETE (soft, status=CANCELLED) → redirect to my listings.

**E. My listings:** owner → `/my-listings` → tabs for cargos/ships → edit/cancel actions.

## 11. Testing strategy

- API: unit (services) + e2e (supertest) for CRUD, filters, ownership, validation.
- Web: Vitest for stores + components; Playwright smoke for post cargo + browse.
- CI: existing pipeline covers build + tests; add e2e smoke for cargo flow.

## 12. Decisions resolved

1. **Brokers in M1:** Out. Owner-only posting (cargo owners post cargo, ship owners post capacity). Brokers can browse/view but cannot create listings. `BROKER` removed from POST decorators.
2. **My-listings retrieval:** `?owner=me` query filter on `GET /cargos` and `GET /ships` (auth required when present). No new endpoints.
3. **Status transitions:** `OPEN ↔ CLOSED` (toggle), `OPEN → CANCELLED` (terminal, no reopen). `DELETE` sets status to CANCELLED (idempotent — 200 if already cancelled). PATCH accepts `status` field with these guards.
4. **Public read of non-OPEN listings:** Public browse defaults to OPEN. Non-OPEN listings return 404 for anonymous users. Owners can fetch their own non-OPEN listings.
5. **MatchScore table in M1:** Create the table in the M1 migration (so M4 can use it without a migration), but don't include it in any M1 API response. Web shows a static "Score pending" placeholder.
6. **Date validation on PATCH:** PATCH does NOT revalidate dates (only create enforces future dates). Owners can edit/cancel expired listings.
7. **Ownership detection on detail page:** Expose `ownerId` in the public detail response (cuid, not PII). Web compares `ownerId === auth.user?.id` to show Edit/Cancel buttons.

## 13. Settled by builder

- **Pagination:** `{ data, total, page, limit }` envelope for cargos/ships. Ports stays bare array (backward compat with M0 tests).
- **Documentation:** "documented" = design doc + README, not OpenAPI/Swagger. No Swagger in M1.

## 14. What's left to the builder

- Exact cargo/ship type enums (can refine).
- Sorting options (by date, weight, price).
- Image upload for cargo/ship (deferred to M5).
- Pagination default page size (20, matching ports).
