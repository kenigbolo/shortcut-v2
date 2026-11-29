# Shortcut v2 M2 Bidding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add two-sided auctions, bid submission, automatic close, and the deal lifecycle to the existing M1 listing marketplace.

**Architecture:** One `Auction` row per listing round, one `Bid` row per bidder, and one `Deal` per auction, all in Prisma/PostgreSQL. Bids are REST writes; server-to-client updates are SSE from Nest's first-party `@Sse()`. Deadlines are processed by an in-process `@nestjs/schedule` interval whose transition function is separately callable with a fixed clock.

**Tech Stack:** NestJS 12 (ESM, `.js` relative imports), Prisma 6 + PostgreSQL 16, `@nestjs/schedule`, `@nestjs/throttler`, class-validator, Vue 3 + Pinia + Tailwind v4, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-29-shortcut-v2-m2-bidding-design.md`. Deployment choices are parked in `docs/deployment-decisions.md`.

## Global Constraints

- Currency is USD; a bid is the total price for the whole listing.
- `price > 0` with at most 2 decimals; `note` max 1000 chars; reject/cancel `reason` non-empty.
- Lowest `ACTIVE` bid wins; ties break by earliest `createdAt`.
- `Deal.acceptBy` = auction close + 48 hours; a rejected auction is replaced by a new auction with a 7-day window.
- Timer interval default `30000` ms via `CLOSE_INTERVAL_MS`; it runs in the API process. No Redis, BullMQ, separate worker, or Socket.IO.
- Bid POST throttling starts at 30 requests/minute per user.
- Bid amounts are private until close; winner and price are public after close.
- Listing status stays `OPEN` through `PROPOSED`, becomes `CLOSED` on `ACCEPTED`/`COMPLETED`, and `CANCELLED` only on owner deletion.
- No broker bidding, counter-offers, payments, messaging, ratings, optimizer scoring, or listing-date changes when an auction closes.
- Auth cookies stay `httpOnly`/`Secure`/`SameSite=strict`; keep the `CORS_ORIGIN` allow-list.
- Mobile-first down to 360px; visible labels, focus rings, and at least 44px touch targets on controls.
- Tests before commits; conventional commit messages; run the full suites before the final commit.

## Review Focus

Each line names an input the spec implies but no ordinary happy-path test exercises. The test that pins it is listed in the owning task's steps.

1. Competitor bid amounts leaking through `GET /auctions/:id` or SSE → Task 4 privacy e2e and Task 2 SSE payload unit test.
2. Double close or duplicate `Deal` after repeated ticks, a late wake, or a rejection that reopens bidding → Task 3 idempotency/catch-up test and Task 6 reject-reopen e2e.
3. Legacy or past-dated listings with no usable auction → Task 1 backfill/seed e2e and Task 4 legacy-detail e2e.
4. Wrong-role or self bidding (cargo owner on cargo, broker, owner on own listing, bid after deadline) → Task 5 denial e2e.
5. A deadline that passes while the API is asleep or the process restarts → Task 3 catch-up test that passes a clock far past `endsAt`.

---

### Task 1: Data model, migration backfill, and seed auctions

**Files:**
- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/<timestamp>_m2_bidding/migration.sql` (generated, then edited)
- Modify: `apps/api/prisma/seed.ts`
- Test: `apps/api/src/auctions/seed-auctions.e2e-spec.ts`

**Interfaces:**
- Consumes: existing `Cargo`, `Ship`, and `seedPorts(prisma)` from `apps/api/prisma/seed.ts`.
- Produces: Prisma enums `AuctionStatus` (`OPEN|CLOSED|CANCELLED`), `BidStatus` (`ACTIVE|WITHDRAWN|EXPIRED`), `DealStatus` (`PROPOSED|ACCEPTED|COMPLETED|CANCELLED`); models `Auction`, `Bid`, `Deal`; and `seedAuctions(prisma: PrismaClient): Promise<void>`.

- [ ] **Step 1: Write the failing e2e test**

In `apps/api/src/auctions/seed-auctions.e2e-spec.ts`, instantiate `PrismaClient`, seed ports, create one `CARGO_OWNER` and one `SHIP_OWNER`, one `Cargo` and one `Ship` whose dates are already in the past, then assert:

```ts
await seedAuctions(prisma);
const auctions = await prisma.auction.findMany();
expect(auctions).toHaveLength(2);
expect(auctions.every((a) => a.status === 'OPEN')).toBe(true);
expect(auctions.every((a) => a.endsAt.getTime() >= Date.now() + 7 * 24 * 60 * 60 * 1000 - 5000)).toBe(true);
await seedAuctions(prisma);
expect(await prisma.auction.count()).toBe(2); // idempotent
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test:e2e --workspace apps/api -- src/auctions/seed-auctions.e2e-spec.ts`
Expected: FAIL — `seedAuctions` and `prisma.auction` do not exist.

- [ ] **Step 3: Add the schema models**

In `apps/api/prisma/schema.prisma`, add the three enums and models below. Use `onDelete: Cascade` on `Auction.cargoId`, `Auction.shipId`, `Bid.auctionId`, and `Deal.auctionId` so existing M1 e2e cleanup (`cargo.deleteMany()` / `ship.deleteMany()`) keeps working. Give `Bid.auctionId` + `Bid.bidderId` a compound unique constraint, and `Deal.auctionId` a unique constraint. `Auction.winnerBidId` is a nullable one-to-one relation to `Bid` named `AuctionWinner` with `onDelete: SetNull`. Add `bids`, buyer/seller deal relations to `User`, and `auction` relations to `Cargo`/`Ship`.

```prisma
model Auction {
  id          String        @id @default(cuid())
  cargoId     String?       @unique
  cargo       Cargo?        @relation(fields: [cargoId], references: [id], onDelete: Cascade)
  shipId      String?       @unique
  ship        Ship?         @relation(fields: [shipId], references: [id], onDelete: Cascade)
  endsAt      DateTime
  status      AuctionStatus @default(OPEN)
  winnerBidId String?       @unique
  winnerBid   Bid?          @relation("AuctionWinner", fields: [winnerBidId], references: [id], onDelete: SetNull)
  bids        Bid[]         @relation("AuctionBids")
  deal        Deal?
  createdAt   DateTime      @default(now())
  updatedAt   DateTime      @updatedAt

  @@index([status, endsAt])
}

model Bid {
  id        String    @id @default(cuid())
  auctionId String
  auction   Auction   @relation("AuctionBids", fields: [auctionId], references: [id], onDelete: Cascade)
  bidderId  String
  bidder    User      @relation(fields: [bidderId], references: [id], onDelete: Cascade)
  price     Decimal   @db.Decimal(12, 2)
  note      String?   @db.VarChar(1000)
  status    BidStatus @default(ACTIVE)
  createdAt DateTime  @default(now())
  updatedAt DateTime  @updatedAt
  winnerOf  Auction?  @relation("AuctionWinner")

  @@unique([auctionId, bidderId])
  @@index([bidderId])
}

model Deal {
  id          String     @id @default(cuid())
  auctionId   String     @unique
  auction     Auction    @relation(fields: [auctionId], references: [id], onDelete: Cascade)
  cargoId     String?
  cargo       Cargo?     @relation(fields: [cargoId], references: [id], onDelete: Cascade)
  shipId      String?
  ship        Ship?      @relation(fields: [shipId], references: [id], onDelete: Cascade)
  buyerId     String
  buyer       User       @relation("DealBuyer", fields: [buyerId], references: [id], onDelete: Cascade)
  sellerId    String
  seller      User       @relation("DealSeller", fields: [sellerId], references: [id], onDelete: Cascade)
  price       Decimal    @db.Decimal(12, 2)
  status      DealStatus @default(PROPOSED)
  rejectReason String?   @db.VarChar(1000)
  acceptBy    DateTime
  completedAt DateTime?
  createdAt   DateTime   @default(now())
  updatedAt   DateTime   @updatedAt

  @@index([buyerId])
  @@index([sellerId])
}
```

- [ ] **Step 4: Generate and edit the migration**

Run `DATABASE_URL=postgresql://shortcut:shortcut@localhost:5433/shortcut_test npm exec --workspace apps/api -- prisma migrate dev --create-only --name m2_bidding` (from the repo root). Then append backfill statements to the generated migration.sql so existing OPEN listings get auctions with a 7-day floor:

```sql
INSERT INTO "Auction" ("id", "cargoId", "endsAt", "status", "createdAt", "updatedAt")
SELECT 'auction-backfill-cargo-' || c."id", c."id",
       GREATEST(c."arrivalDate", NOW() + INTERVAL '7 days'), 'OPEN', NOW(), NOW()
FROM "Cargo" c WHERE c."status" = 'OPEN';

INSERT INTO "Auction" ("id", "shipId", "endsAt", "status", "createdAt", "updatedAt")
SELECT 'auction-backfill-ship-' || s."id", s."id",
       GREATEST(s."departureDate", NOW() + INTERVAL '7 days'), 'OPEN', NOW(), NOW()
FROM "Ship" s WHERE s."status" = 'OPEN';
```

Apply it with `DATABASE_URL=postgresql://shortcut:shortcut@localhost:5433/shortcut_test npm exec --workspace apps/api -- prisma migrate deploy`, then run `npm exec --workspace apps/api -- prisma generate`.

- [ ] **Step 5: Add the seed helper**

In `apps/api/prisma/seed.ts`, export `seedAuctions(prisma: PrismaClient): Promise<void>`. For each demo cargo/ship, upsert its `Auction` with `where: { cargoId }` or `where: { shipId }` (never by a generated id — a dev DB may already contain the migration's backfilled row for that listing), `create` with stable id `auction-demo-<listing id>`, `endsAt = max(listing date, now + 7 days)`, and `status: OPEN`. On update, change `endsAt` only when the existing auction is `OPEN` and has zero bids; otherwise leave the row untouched. Call `seedAuctions(prisma)` from the entrypoint after `seedListings(prisma)`.

- [ ] **Step 6: Run the test to verify it passes**

Run: `npm run test:e2e --workspace apps/api -- src/auctions/seed-auctions.e2e-spec.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/api/prisma apps/api/src/auctions/seed-auctions.e2e-spec.ts
git commit -m "feat(api): add auction, bid and deal schema with backfill"
```

---

### Task 2: Auction event bus and SSE route

**Files:**
- Create: `apps/api/src/auctions/auction-events.service.ts`, `apps/api/src/auctions/auctions.controller.ts`, `apps/api/src/auctions/auctions.module.ts`
- Modify: `apps/api/src/app.module.ts`
- Test: `apps/api/src/auctions/auction-events.service.spec.ts`

**Interfaces:**
- Consumes: `Public`, `OptionalJwtAuthGuard`, `PrismaService` (global).
- Produces: `AuctionEvent` union and `AuctionEventsService.emit(event: AuctionEvent): void` / `stream(auctionId: string): Observable<MessageEvent>`; `@Controller('auctions')` with `@Sse(':id/events')`; `AuctionsModule` exporting `AuctionEventsService`.

- [ ] **Step 1: Write the failing unit test**

```ts
it('streams only events for the matching auction', () => {
  const events = new AuctionEventsService();
  const seen: AuctionEvent[] = [];
  const sub = events.stream('a1').subscribe((message) => seen.push(message.data as AuctionEvent));
  events.emit({ type: 'bid.count', auctionId: 'a2', bidCount: 3 });
  events.emit({ type: 'bid.count', auctionId: 'a1', bidCount: 2 });
  expect(seen).toEqual([{ type: 'bid.count', auctionId: 'a1', bidCount: 2 }]);
  sub.unsubscribe();
});

it('never includes bid amounts in a close event payload', () => {
  const events = new AuctionEventsService();
  const seen: AuctionEvent[] = [];
  events.stream('a1').subscribe((message) => seen.push(message.data as AuctionEvent));
  events.emit({
    type: 'auction.closed', auctionId: 'a1', status: 'CLOSED',
    winner: { bidderId: 'u1', username: 'shipowner', price: '12000.00' },
  });
  expect(seen[0]).not.toHaveProperty('bids');
  expect(Object.keys(seen[0])).toEqual(['type', 'auctionId', 'status', 'winner']);
});
```

Define `AuctionEvent` as exactly these three variants: `bid.count` with `bidCount: number`; `auction.closed` with `status: 'CLOSED' | 'CANCELLED'` and `winner: { bidderId; username; price } | null`; `deal.updated` with `dealId`, `status: DealStatus`, and optional `acceptBy: string`. No other fields.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test --workspace apps/api -- src/auctions/auction-events.service.spec.ts`
Expected: FAIL — module cannot be resolved.

- [ ] **Step 3: Implement the event bus and route**

`AuctionEventsService` keeps a `Map<string, Subject<MessageEvent>>`; `stream()` creates the subject on first subscription and returns `asObservable()`, `emit()` forwards the event object as `MessageEvent.data` to that auction's subject and ignores auctions with no subject. In `AuctionsController`, add:

```ts
@Public()
@UseGuards(OptionalJwtAuthGuard)
@Sse(':id/events')
stream(@Param('id') id: string): Observable<MessageEvent> {
  return this.events.stream(id);
}
```

Register `AuctionsController`, `AuctionEventsService` in `AuctionsModule`, export the service, and import `AuctionsModule` in `AppModule`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test --workspace apps/api -- src/auctions/auction-events.service.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/auctions apps/api/src/app.module.ts
git commit -m "feat(api): stream auction events over SSE"
```

---

### Task 3: Auction close and deal acceptance transitions

**Files:**
- Create: `apps/api/src/auctions/auction-transitions.service.ts`, `apps/api/src/auctions/auction-transitions.e2e-spec.ts`
- Modify: `apps/api/src/auctions/auctions.module.ts`, `apps/api/src/app.module.ts`
- Test: `apps/api/src/auctions/auction-transitions.e2e-spec.ts`

**Interfaces:**
- Consumes: `AuctionEventsService.emit`, `PrismaService`.
- Produces: `AuctionTransitionsService.processDue(now: Date): Promise<void>` and `runScheduledTransitions(): Promise<void>`.

- [ ] **Step 1: Write the failing e2e tests**

Using the same app/agent setup as `apps/api/src/cargos/cargos.e2e-spec.ts`, create cargo/ship listings and auctions/bids directly with Prisma. Assert:

```ts
await transitions.processDue(new Date('2026-06-01T12:00:00.000Z'));
const closed = await prisma.auction.findUnique({ where: { id: auctionId } });
expect(closed.status).toBe('CLOSED');
const deal = await prisma.deal.findUnique({ where: { auctionId } });
expect(deal).toMatchObject({ status: 'PROPOSED', price: expect.anything(), buyerId, sellerId });
expect(deal.acceptBy.toISOString()).toBe('2026-06-03T12:00:00.000Z');
expect((await prisma.cargo.findUnique({ where: { id: cargoId } })).status).toBe('OPEN');

await transitions.processDue(new Date('2026-06-01T12:00:00.000Z'));
expect(await prisma.deal.count({ where: { auctionId } })).toBe(1); // idempotent

await transitions.processDue(new Date('2026-06-03T13:00:00.000Z')); // late catch-up
expect((await prisma.deal.findUnique({ where: { auctionId } })).status).toBe('ACCEPTED');
expect((await prisma.cargo.findUnique({ where: { id: cargoId } })).status).toBe('CLOSED');
```

Also assert: with two bids of equal price, the earlier `createdAt` wins; with no `ACTIVE` bids the auction becomes `CANCELLED` and no deal is created; and an auction whose `endsAt` is a week in the past still closes when `processDue()` is called with a clock past that date.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test:e2e --workspace apps/api -- src/auctions/auction-transitions.e2e-spec.ts`
Expected: FAIL — `AuctionTransitionsService` does not exist.

- [ ] **Step 3: Implement the transitions**

`processDue(now)` does two passes. Pass 1: `prisma.auction.findMany({ where: { status: OPEN, endsAt: { lte: now } } })`; for each, in `prisma.$transaction(async (tx) => ...)`, re-check with `tx.auction.updateMany({ where: { id, status: OPEN }, data: { status: CLOSED, winnerBidId } })` and only continue when `count === 1`; pick the winner with `tx.bid.findFirst({ where: { auctionId, status: ACTIVE }, orderBy: [{ price: 'asc' }, { createdAt: 'asc' }], include: { bidder: { select: { username: true } } } })`; if no winner, set the auction `CANCELLED` instead and emit `auction.closed` with `winner: null`; otherwise create the unique `Deal` (`PROPOSED`, `acceptBy: new Date(now.getTime() + 48 * 3600 * 1000)`, mirrored cargo/ship ids, buyer = winning bidder, seller = listing owner) and emit `auction.closed` plus `deal.updated`. Pass 2: `prisma.deal.findMany({ where: { status: PROPOSED, acceptBy: { lte: now } } })`; for each, conditionally `updateMany` to `ACCEPTED`, set the listing to `CLOSED`, and emit `deal.updated`. Use `now` only for comparisons and derived deadlines — never `Date.now()` inside the transition body.

Add `runScheduledTransitions()` with `@Interval(Number(process.env.CLOSE_INTERVAL_MS ?? 30000))` that returns immediately when `process.env.NODE_ENV === 'test'` and otherwise calls `processDue(new Date())`. Import `ScheduleModule.forRoot()` once in `AppModule` and add `AuctionTransitionsService` to `AuctionsModule` providers/exports.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test:e2e --workspace apps/api -- src/auctions/auction-transitions.e2e-spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/auctions apps/api/src/app.module.ts
git commit -m "feat(api): close auctions and accept deals on a schedule"
```

---

### Task 4: Listing integration and auction summaries

**Files:**
- Modify: `apps/api/src/cargos/cargos.service.ts`, `apps/api/src/cargos/cargos.module.ts`, `apps/api/src/ships/ships.service.ts`, `apps/api/src/ships/ships.module.ts`
- Create: `apps/api/src/auctions/auctions.service.ts`
- Modify: `apps/api/src/auctions/auctions.controller.ts`
- Test: `apps/api/src/auctions/auctions.e2e-spec.ts`

**Interfaces:**
- Consumes: `AuctionEventsService`, `CargosService`, `ShipsService`.
- Produces: `AuctionsService.summary(id: string, viewer?: { id: string; role: string }): Promise<AuctionSummary>` and `summaryForListing(kind: 'cargo' | 'ship', listingId: string, viewerId?: string): Promise<AuctionSummary | null>`; `AuctionSummary = { id; status; endsAt; bidCount; winner: { bidderId; username; price } | null; bids?: BidView[]; ownBid?: BidView | null }`; `BidView = { id; bidderId; price; note; status; createdAt }`. Cargo/ship detail responses gain `auction: AuctionSummary | null`.

- [ ] **Step 1: Write the failing e2e tests**

Using registered cargo-owner/ship-owner agents and `POST /cargos` / `POST /ships`, assert:

```ts
const detail = await ownerAgent.get(`/cargos/${cargoId}`);
expect(detail.body.auction).toMatchObject({ status: 'OPEN', bidCount: 0 });
expect(new Date(detail.body.auction.endsAt).toISOString()).toBe(arrivalDateIso);

const publicSummary = await strangerAgent.get(`/auctions/${auctionId}`);
expect(publicSummary.body).not.toHaveProperty('bids');
expect(publicSummary.body).not.toHaveProperty('ownBid');
expect(publicSummary.body.winner).toBeNull();

const legacy = await prisma.cargo.create({ data: { ...cargoData, status: 'OPEN' } });
expect((await strangerAgent.get(`/cargos/${legacy.id}`)).body.auction).toBeNull();

await ownerAgent.delete(`/cargos/${cargoId}`);
expect((await prisma.auction.findUnique({ where: { id: auctionId } })).status).toBe('CANCELLED');
```

Also assert that `PATCH /cargos/:id` with `status: 'CLOSED'` cancels the auction and any `PROPOSED` deal, and that the same four assertions hold for a ship listing.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test:e2e --workspace apps/api -- src/auctions/auctions.e2e-spec.ts`
Expected: FAIL — `/auctions/:id` returns 404 and detail responses have no `auction`.

- [ ] **Step 3: Implement auction creation, cleanup, and summary**

In `CargosService.create` and `ShipsService.create`, wrap the listing create and an `auction.create` (`endsAt` = `arrivalDate` / `departureDate`) in one `prisma.$transaction`. In each service's `cancel()` and in `update()` when `dto.status` moves away from `OPEN`, wrap the listing write plus these cascades in one `prisma.$transaction`: all `OPEN` auctions for that listing become `CANCELLED`, all `PROPOSED` deals become `CANCELLED`, and all `ACTIVE` bids become `EXPIRED`. Do not change `endsAt` on date edits. Inject `AuctionsService` into both services and import `AuctionsModule` in `CargosModule` and `ShipsModule`. In `findOne()`, include the summary via `AuctionsService.summaryForListing('cargo' | 'ship', id, userId)` and return `auction: null` when none exists.

Implement `AuctionsService.summary(id, viewer)`: fetch the auction with its listing owner and `bids` (including bidder username); compute `bidCount` from `ACTIVE` bids; include `winner` only when `status === CLOSED` and `winnerBidId` is set; include `bids` only when `viewer?.id === listingOwnerId`; include `ownBid` only when `viewer?.id` matches a bid. Add `@Public() @UseGuards(OptionalJwtAuthGuard) @Get(':id')` to `AuctionsController`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test:e2e --workspace apps/api -- src/auctions/auctions.e2e-spec.ts`
Expected: PASS.

- [ ] **Step 5: Run all API tests to confirm M1 contracts still hold**

Run: `npm run test --workspace apps/api` and `npm run test:e2e --workspace apps/api`
Expected: all PASS, including the pre-existing cargos/ships/user/port suites.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src
git commit -m "feat(api): create auctions with listings and expose summaries"
```

---

### Task 5: Bid endpoints

**Files:**
- Create: `apps/api/src/bids/bids.module.ts`, `bids.controller.ts`, `bids.service.ts`, `dto/place-bid.dto.ts`, `dto/update-bid.dto.ts`
- Modify: `apps/api/src/app.module.ts`
- Test: `apps/api/src/bids/bids.e2e-spec.ts`

**Interfaces:**
- Consumes: `AuctionEventsService.emit`, `AuctionsService`, `ThrottlerGuard`.
- Produces: `POST /auctions/:id/bids` → `BidView`; `PATCH /bids/:id` → `BidView`; `DELETE /bids/:id` → `BidView`; `GET /bids/mine` → `BidMineItem[]`.

- [ ] **Step 1: Write the failing e2e tests**

With a cargo listing owned by a cargo owner and a registered ship owner, assert:

```ts
const placed = await shipAgent.post(`/auctions/${auctionId}/bids`).send({ price: '12400.00', note: 'Prompt shipment' });
expect(placed.status).toBe(201);
expect(placed.body).toMatchObject({ price: '12400.00', status: 'ACTIVE' });

const replaced = await shipAgent.patch(`/bids/${placed.body.id}`).send({ price: '12000.00' });
expect(replaced.body.price).toBe('12000.00');
expect(await shipAgent.get(`/auctions/${auctionId}`)).toMatchObject({ bidCount: 1 });

const stranger = await strangerAgent.get(`/auctions/${auctionId}`);
expect(stranger.body).not.toHaveProperty('bids');
expect(stranger.body).not.toHaveProperty('ownBid');
expect((await shipAgent.get(`/auctions/${auctionId}`)).body.ownBid.price).toBe('12000.00');
expect((await ownerAgent.get(`/auctions/${auctionId}`)).body.bids[0].price).toBe('12000.00');
```

Also assert 403 for a cargo owner bidding on cargo, a broker, and the listing owner; 400 for `price: '0'`, `price: '-1'`, a note over 1000 chars, and a bid after `endsAt`; and that `DELETE /bids/:id` sets status `WITHDRAWN` and reduces `bidCount` to 0.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test:e2e --workspace apps/api -- src/bids/bids.e2e-spec.ts`
Expected: FAIL — routes return 404.

- [ ] **Step 3: Implement bid validation and mutations**

In `PlaceBidDto`, use `@IsDecimal()` plus `@Matches(/^(?!0+(?:\.0+)?$)\d+(?:\.\d{1,2})?$/)` for `price` and `@IsOptional() @IsString() @MaxLength(1000)` for `note`; `UpdateBidDto` uses `PartialType(PlaceBidDto)`. In `BidsService`, resolve the auction's listing kind; require `SHIP_OWNER` for cargo auctions and `CARGO_OWNER` for ship auctions, reject the listing owner, and require `auction.status === OPEN` and `endsAt > now`. Place uses `prisma.bid.upsert` on `(auctionId, bidderId)` resetting `status: ACTIVE`; update/withdraw require the caller to be the bidder and the auction still open. Emit `bid.count` after every successful mutation. `GET /bids/mine` returns the caller's bids with listing summary and `deal: { id, status } | null`. Apply `@UseGuards(ThrottlerGuard)` and `@Throttle(30, 60)` to the POST handler. Register `BidsModule` in `AppModule`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test:e2e --workspace apps/api -- src/bids/bids.e2e-spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src
git commit -m "feat(api): add two-sided bidding with private bid reads"
```

---

### Task 6: Deal lifecycle endpoints

**Files:**
- Create: `apps/api/src/deals/deals.module.ts`, `deals.controller.ts`, `deals.service.ts`, `dto/deal-reason.dto.ts`
- Modify: `apps/api/src/app.module.ts`
- Test: `apps/api/src/deals/deals.e2e-spec.ts`

**Interfaces:**
- Consumes: `AuctionEventsService.emit`, `AuctionsService`.
- Produces: `GET /deals?participant=me` → `DealView[]`; `GET /deals/:id` → `DealView`; `PATCH /deals/:id/reject`, `/complete`, `/cancel` → `DealView`.

- [ ] **Step 1: Write the failing e2e tests**

Create a deal via `AuctionTransitionsService.processDue()` past `endsAt`, then assert:

```ts
const rejected = await ownerAgent.patch(`/deals/${dealId}/reject`).send({ reason: 'Wrong vessel' });
expect(rejected.status).toBe(200);
expect(rejected.body.status).toBe('CANCELLED');
const oldAuction = await prisma.auction.findUnique({ where: { id: auctionId } });
const rounds = await prisma.auction.count({ where: { cargoId } });
expect(oldAuction.status).toBe('CANCELLED');
expect(rounds).toBe(2); // a fresh auction row, not a reused one
expect((await prisma.bid.findFirst({ where: { auctionId } })).status).toBe('EXPIRED');
expect((await ownerAgent.get(`/cargos/${cargoId}`)).body.status).toBe('OPEN');
```

Also assert: only the seller can reject and only while `PROPOSED`; `reason` is required; either participant can `complete` only after auto-accept; either can `cancel` before `COMPLETED`; buyer cancellation is terminal (auction stays `CLOSED`, no new round); `GET /deals?participant=me` returns only the caller's deals; a non-participant gets 404 on deal reads and actions.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test:e2e --workspace apps/api -- src/deals/deals.e2e-spec.ts`
Expected: FAIL — routes return 404.

- [ ] **Step 3: Implement deal reads and transitions**

`DealView` mirrors the Prisma fields as strings/ISO dates and adds `listing: { id; kind; from; to; date }`. Reject runs in one transaction: verify `sellerId === user.id` and `status === PROPOSED`, set the deal `CANCELLED` with `rejectReason`, set the auction and its active bids to `CANCELLED`/`EXPIRED`, and create a new `Auction` for the same listing with `endsAt = now + 7 days`; emit `deal.updated`. `complete` requires `ACCEPTED` and either participant, sets `COMPLETED`/`completedAt`. `cancel` requires either participant and status other than `COMPLETED`, sets `CANCELLED` with reason and the listing `CLOSED`; it never reopens bidding. `GET /deals` requires `participant=me` and returns 400 otherwise. All reads and actions return 404 for non-participants. Register `DealsModule` in `AppModule`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test:e2e --workspace apps/api -- src/deals/deals.e2e-spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src
git commit -m "feat(api): add deal rejection, completion and cancellation"
```

---

### Task 7: Web types, API client, and stores

**Files:**
- Modify: `apps/web/src/types/api.ts`, `apps/web/src/api/client.ts`
- Create: `apps/web/src/stores/auction.ts`, `bid.ts`, `deal.ts` and matching `.spec.ts` files

**Interfaces:**
- Consumes: existing `api` axios instance and Pinia store pattern from `apps/web/src/stores/cargo.ts`.
- Produces: TS types `AuctionStatus`, `BidStatus`, `DealStatus`, `AuctionSummary`, `BidView`, `BidMineItem`, `DealView`; `auctionsApi.get(id)`, `auctionsApi.eventsUrl(id)`; `bidsApi.place/update/withdraw/mine`; `dealsApi.list/get/reject/complete/cancel`; stores `useAuctionStore`, `useBidStore`, `useDealStore`.

- [ ] **Step 1: Write the failing store tests**

Mock `apps/web/src/api/client.ts` with `vi.mock`. Assert:

```ts
const auction = useAuctionStore();
await auction.fetch('a1');
expect(auction.current?.bidCount).toBe(2);
auction.subscribe('a1');
expect(mockEventSource.url).toBe(`${import.meta.env.VITE_API_URL}/auctions/a1/events`);
mockEventSource.emitMessage({ type: 'bid.count', auctionId: 'a1', bidCount: 3 });
expect(auction.current?.bidCount).toBe(3);
mockEventSource.emitError();
expect(mockApiGet).toHaveBeenCalledWith('/auctions/a1'); // REST refetch on error
auction.unsubscribe();
expect(mockEventSource.close).toHaveBeenCalled();
```

Also assert `useBidStore.place()` appends to `mine` after a successful POST and leaves state unchanged on a rejected promise; `useBidStore.withdraw()` updates the matching item's status; `useDealStore.reject()` sends the reason and replaces the item; `useDealStore.complete()` sends no body.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test --workspace apps/web -- src/stores/auction.spec.ts src/stores/bid.spec.ts src/stores/deal.spec.ts`
Expected: FAIL — modules cannot be resolved.

- [ ] **Step 3: Implement types, client methods, and stores**

Add the types verbatim from Task 4/5/6 Interfaces to `apps/web/src/types/api.ts` and add `auction: AuctionSummary | null` to `Cargo` and `Ship`. In `client.ts`, add `auctionsApi.eventsUrl(id) = \`${baseURL}/auctions/${encodeURIComponent(id)}/events\`` and REST methods for all Task 4/5/6 endpoints. Each store follows `cargo.ts`: `items`/`current`, `loading`, `error`, `fetch*` with error-to-message via `toErrorMessage`, and no stale data after a failed fetch. `useAuctionStore.subscribe()` constructs `new EventSource(url, { withCredentials: true })`, parses `event.data`, updates `current`, and on `error` calls `fetch(id)` (EventSource reconnects itself); `unsubscribe()` closes the stream.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run test --workspace apps/web -- src/stores/auction.spec.ts src/stores/bid.spec.ts src/stores/deal.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src
git commit -m "feat(web): add auction, bid and deal stores"
```

---

### Task 8: Auction panel on both detail pages

**Files:**
- Create: `apps/web/src/components/AuctionPanel.vue`, `apps/web/src/components/AuctionPanel.spec.ts`
- Modify: `apps/web/src/views/CargoDetailView.vue`, `apps/web/src/views/ShipDetailView.vue`, and their existing `.spec.ts` files

**Interfaces:**
- Consumes: `useAuctionStore`, `useBidStore`, `useAuthStore`, `Cargo/Ship.auction`.
- Produces: `<AuctionPanel :listing-id="id" kind="cargo|ship" :owner-id="listing.ownerId" />`.

- [ ] **Step 1: Write the failing component test**

With mocked stores and `auth.user = { id: 'u2', role: 'SHIP_OWNER' }`, mount `AuctionPanel` with `kind: 'cargo'`, `ownerId: 'u1'`, and an auction summary with `bidCount: 2` and `endsAt` 10 minutes from now. Assert:

```ts
expect(wrapper.get('[data-testid="auction-countdown"]').text()).toMatch(/09:5\d|10:00/);
expect(wrapper.get('[data-testid="bid-count"]').text()).toContain('2');
expect(wrapper.get('input[type="number"][aria-label="Your bid (USD)"]')).toBeTruthy();
expect(wrapper.text()).not.toContain('12400.00'); // no competitor amounts
```

Repeat with `role: 'CARGO_OWNER'` and assert the bid form is absent; set `status: 'CLOSED'` with `winner.price` and assert the price is rendered.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test --workspace apps/web -- src/components/AuctionPanel.spec.ts`
Expected: FAIL — component does not exist.

- [ ] **Step 3: Build the panel and mount it**

`AuctionPanel` fetches the summary on mount, subscribes to SSE, unsubscribes on unmount, and calls `fetch(id)` again on `document.visibilitychange` when the page becomes visible. Countdown uses a 1-second interval derived from `endsAt`, cleared in `onUnmounted`, with `aria-live="off"` for the ticking clock; the activity list uses `aria-live="polite"`. Show the bid form only when `auth.user.role` is the opposite side and `ownerId !== auth.user.id` and status is `OPEN`; show the caller's own bid with edit/withdraw controls; show all amounts only to the listing owner; show `winner.price` only after close. Use existing `BaseCard`, `BaseButton`, and `Toast` classes and 44px-min controls. Mount the panel in both detail views inside the existing right-hand column, above the "Match score" card; leave `ScorePending` untouched.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run test --workspace apps/web -- src/components/AuctionPanel.spec.ts src/views/CargoDetailView.spec.ts src/views/ShipDetailView.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src
git commit -m "feat(web): show live auction panel on listing details"
```

---

### Task 9: Bids and deals in the workspace, browser smoke

**Files:**
- Modify: `apps/web/src/views/MyListingsView.vue`, `apps/web/src/views/MyListingsView.spec.ts`
- Create: `apps/web/e2e/bidding-smoke.spec.ts`

**Interfaces:**
- Consumes: `useBidStore`, `useDealStore`, `useCargoStore`, `useShipStore`.
- Produces: workspace tabs `cargo`, `ship`, `bids`, `deals`; Playwright smoke for the two-sided bid flow.

- [ ] **Step 1: Write the failing tests**

Extend `MyListingsView.spec.ts` with assertions that four tabs render and that switching to `bids` lists `bid.price` and a `WITHDRAWN` badge, while switching to `deals` shows `acceptBy` and the `Reject` action for a `PROPOSED` deal owned by the current user. In `apps/web/e2e/bidding-smoke.spec.ts`, register a cargo owner and a ship owner, post cargo as the cargo owner, log in as the ship owner, open the cargo detail page, place a bid, then log back as the cargo owner and assert the detail page shows one bid at the submitted price.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test --workspace apps/web -- src/views/MyListingsView.spec.ts` and `npm run test:e2e --workspace apps/web -- e2e/bidding-smoke.spec.ts`
Expected: FAIL — extra tabs/actions missing; browser flow cannot find the bid form.

- [ ] **Step 3: Implement the workspace tabs**

Add `'bids'` and `'deals'` to the `Tab` union and `tabs` array in `MyListingsView.vue`. Fetch on tab activation via `useBidStore.fetchMine()` / `useDealStore.fetchMine()`. Render bid rows with listing link, price, status badge, and withdraw button for `ACTIVE` bids; deal rows with listing link, status, accept-by countdown, and owner-only `Reject` (prompts for a reason), plus `Complete` for `ACCEPTED` and `Cancel` for both participants. Keep existing cargo/ship tab behavior unchanged. Add the new tabpanel assertions to the view spec.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run test --workspace apps/web -- src/views/MyListingsView.spec.ts` and `npm run test:e2e --workspace apps/web -- e2e/bidding-smoke.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src apps/web/e2e
git commit -m "feat(web): add my bids and deals workspace tabs"
```

---

### Task 10: Full verification and documentation

**Files:**
- Modify: `README.md`
- Modify: `.env.example` (add `CLOSE_INTERVAL_MS`)

**Interfaces:**
- Consumes: all prior tasks; `docs/deployment-decisions.md`.
- Produces: documented M2 behavior and env var; a green full-suite run.

- [ ] **Step 1: Update docs**

In `README.md`, replace the "bidding is not implemented" status with a short M2 section describing the bid → 48-hour rejection window → deal flow, SSE updates, and `CLOSE_INTERVAL_MS`. In `.env.example`, add `CLOSE_INTERVAL_MS=30000` with a comment that it is the auction/deal tick interval. Do not change deployment decisions.

- [ ] **Step 2: Run the full API suite**

Run: `npm run lint --workspace apps/api`, `npm run test --workspace apps/api`, `npm run test:e2e --workspace apps/api`, `npm run build --workspace apps/api`
Expected: all PASS with zero failures.

- [ ] **Step 3: Run the full web suite**

Run: `npm run test --workspace apps/web`, `npm run build --workspace apps/web`, `npm run test:e2e --workspace apps/web`
Expected: all PASS with zero failures.

- [ ] **Step 4: Commit**

```bash
git add README.md .env.example
git commit -m "docs: describe M2 bidding and scheduler configuration"
```
