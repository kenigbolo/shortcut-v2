# Shortcut v2 — M1 Marketplace Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the marketplace core — cargo and ship-capacity listings with CRUD, filters, browse/detail UI, and a placeholder for optimizer scores — on top of the M0 foundation.

**Architecture:** Two new NestJS modules (`cargos`, `ships`) with Prisma models, DTOs, services, controllers, and e2e tests, mirroring the existing `ports`/`users` patterns. Vue 3 views + Pinia stores for browse/create/edit/detail, reusing M0 components. MatchScore table created but not populated (M4). Bidding, messaging, ratings deferred to M2/M3.

**Tech Stack:** Node 20, NestJS 10, Prisma 5, PostgreSQL 16, Vue 3, Vite 5, Pinia, Vue Router, Tailwind v4, Vitest, Playwright, Docker Compose.

**Spec:** `docs/superpowers/specs/2026-11-16-shortcut-v2-m1-marketplace-design.md`

**Scope note:** This plan covers **Milestone M1 only**. Bidding (M2), messaging/ratings (M3), optimizer (M4), trust/polish (M5) are separate plans.

## Global Constraints

- Node 20 LTS; Postgres 16, Redis 7.
- Passwords hashed with bcrypt cost ≥ 12 (inherited from M0).
- JWT access TTL 15m, refresh TTL 7d, rotated on use, stored hashed.
- All inputs validated via DTOs (class-validator) on API.
- Prisma for all DB access — no raw SQL string interpolation.
- RBAC: every route guarded; ownership checks on mutations.
- Docker Compose must bring up the full stack with `docker compose up`.
- Tests required for each task before commit (TDD).
- **UI must be modern and sleek:** Tailwind + maritime palette (ink/navy + sea-teal + sand), light + dark mode, 8px spacing, 12–16px radii, soft shadows, purposeful 150–250ms motion, mobile-first (usable at 360px), Lighthouse a11y ≥ 90. No Bootstrap/jQuery.
- **Email/username normalized** (lowercase + trim) on write and lookup (M0 fix).

## Review Focus

- Ownership checks: a user must not read/mutate another user's listing. Only the owner (or admin) can edit/delete.
- Role gating: Cargo Owners post cargo, Ship Owners post ship capacity. Brokers cannot post in M1.
- Filter correctness: port filters, weight/space ranges, date ranges, status filter must return correct subsets and not leak non-OPEN listings to anonymous users.
- Pagination contract: `{ data, total, page, limit }` envelope for cargos/ships. Must be consistent between API and web.
- Status transitions: OPEN↔CLOSED toggle, OPEN→CANCELLED terminal. CANCELLED is not reversible. DELETE = soft cancel.
- Public detail: `ownerId` exposed (cuid, not PII) for ownership detection; non-OPEN listings return 404 to anonymous users.
- MatchScore: table created but not populated; web shows "Score pending" placeholder. No API endpoint in M1.

---

### Task 1: Prisma schema — Cargo, Ship, MatchScore models + enums

**Files:**
- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/<timestamp>_m1_marketplace/migration.sql` (via prisma migrate dev)

**Interfaces:**
- Produces: `Cargo`, `Ship`, `MatchScore` models; `CargoType`, `ShipType`, `CargoStatus`, `ShipStatus` enums; Prisma Client types.

- [ ] **Step 1: Add models and enums to schema**

Append to `apps/api/prisma/schema.prisma`:

```prisma
enum CargoType {
  BULK
  GENERAL_CARGO
  CONTAINER
  LIQUID
  OTHER
}

enum ShipType {
  BULK_CARRIER
  GENERAL_CARGO
  CONTAINER
  TANKER
  OTHER
}

enum CargoStatus {
  OPEN
  CLOSED
  CANCELLED
}

enum ShipStatus {
  OPEN
  CLOSED
  CANCELLED
}

model Cargo {
  id                String       @id @default(cuid())
  ownerId           String
  owner             User         @relation("CargoOwner", fields: [ownerId], references: [id], onDelete: Cascade)
  weight            Decimal      @db.Decimal(12, 3)
  volume            Decimal?     @db.Decimal(12, 3)
  density           Decimal?     @db.Decimal(12, 3)
  type              CargoType    @default(BULK)
  presentPortId     String
  presentPort       Port         @relation("CargoPresentPort", fields: [presentPortId], references: [id])
  destinationPortId String
  destinationPort   Port         @relation("CargoDestinationPort", fields: [destinationPortId], references: [id])
  arrivalDate       DateTime
  status            CargoStatus  @default(OPEN)
  description       String?      @db.VarChar(2000)
  createdAt         DateTime     @default(now())
  updatedAt         DateTime     @updatedAt
  matchScores       MatchScore[]

  @@index([ownerId])
  @@index([presentPortId])
  @@index([destinationPortId])
  @@index([status])
  @@index([type])
}

model Ship {
  id                String       @id @default(cuid())
  ownerId           String
  owner             User         @relation("ShipOwner", fields: [ownerId], references: [id], onDelete: Cascade)
  grossTonne        Decimal      @db.Decimal(12, 3)
  deadWeight        Decimal      @db.Decimal(12, 3)
  imo               String?
  type              ShipType     @default(BULK_CARRIER)
  presentPortId     String
  presentPort       Port         @relation("ShipPresentPort", fields: [presentPortId], references: [id])
  destinationPortId String?
  destinationPort   Port?        @relation("ShipDestinationPort", fields: [destinationPortId], references: [id])
  departureDate     DateTime
  availableSpace    Decimal      @db.Decimal(12, 3)
  price             Decimal?     @db.Decimal(12, 2)
  status            ShipStatus   @default(OPEN)
  createdAt         DateTime     @default(now())
  updatedAt         DateTime     @updatedAt
  matchScores       MatchScore[]

  @@index([ownerId])
  @@index([presentPortId])
  @@index([destinationPortId])
  @@index([status])
  @@index([type])
}

model MatchScore {
  id                  String   @id @default(cuid())
  cargoId             String
  cargo               Cargo    @relation(fields: [cargoId], references: [id], onDelete: Cascade)
  shipId              String
  ship                Ship     @relation(fields: [shipId], references: [id], onDelete: Cascade)
  utilizationPct      Float?
  co2KgPerTonneMile   Float?
  ballastAvoided      Float?
  suggestedSpeedKnots Float?
  confidence          Float?
  explanation         String?
  computedAt          DateTime?
  createdAt           DateTime @default(now())

  @@unique([cargoId, shipId])
  @@index([cargoId])
  @@index([shipId])
}
```

Also update `User` model to add relations:
```prisma
  cargos            Cargo[]      @relation("CargoOwner")
  ships             Ship[]       @relation("ShipOwner")
```

And `Port` model to add relations:
```prisma
  cargoPresent      Cargo[]      @relation("CargoPresentPort")
  cargoDestination  Cargo[]      @relation("CargoDestinationPort")
  shipPresent       Ship[]       @relation("ShipPresentPort")
  shipDestination   Ship[]       @relation("ShipDestinationPort")
```

- [ ] **Step 2: Run migration**

```bash
cd apps/api
DATABASE_URL=postgresql://shortcut:shortcut@localhost:5433/shortcut npx prisma migrate dev --name m1_marketplace
npx prisma generate
```

Expected: migration created, Prisma Client regenerated with new types.

- [ ] **Step 3: Verify migration applied**

```bash
DATABASE_URL=postgresql://shortcut:shortcut@localhost:5433/shortcut npx prisma migrate status
```

Expected: "Database schema is up to date!"

- [ ] **Step 4: Commit**

```bash
git add apps/api/prisma/
git commit -m "feat(api): add Cargo, Ship, MatchScore models + enums for M1"
```

---

### Task 2: Cargo module — DTOs, service, controller, module, e2e tests

**Files:**
- Create: `apps/api/src/cargos/dto/create-cargo.dto.ts`
- Create: `apps/api/src/cargos/dto/update-cargo.dto.ts`
- Create: `apps/api/src/cargos/dto/list-cargos.dto.ts`
- Create: `apps/api/src/cargos/cargos.service.ts`
- Create: `apps/api/src/cargos/cargos.controller.ts`
- Create: `apps/api/src/cargos/cargos.module.ts`
- Create: `apps/api/src/cargos/cargos.e2e-spec.ts`
- Modify: `apps/api/src/app.module.ts` (import CargosModule)

**Interfaces:**
- Consumes: `PrismaService`, `Port` model, `User`/`Role` from Prisma, `@CurrentUser`, `@Public`, `@Roles` decorators, global `JwtAuthGuard`/`RolesGuard`.
- Produces: `CargosService` (create, findAll, findOne, update, cancel), `CargosController` (POST/GET/GET:id/PATCH/DELETE), `CreateCargoDto`, `UpdateCargoDto`, `ListCargosDto`, `CargoResponse` shape `{ id, ownerId, weight, volume, density, type, presentPort, destinationPort, arrivalDate, status, description, createdAt, updatedAt }`.

- [ ] **Step 1: Write CreateCargoDto**

```typescript
// apps/api/src/cargos/dto/create-cargo.dto.ts
import { IsDecimal, IsEnum, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { CargoType } from '@prisma/client';

export class CreateCargoDto {
  @IsDecimal({ decimal_digits: 'any' })
  @Min(0.001)
  weight!: string;

  @IsOptional()
  @IsDecimal({ decimal_digits: 'any' })
  @Min(0)
  volume?: string;

  @IsOptional()
  @IsDecimal({ decimal_digits: 'any' })
  @Min(0)
  density?: string;

  @IsEnum(CargoType)
  type!: CargoType;

  @IsString()
  presentPortId!: string;

  @IsString()
  destinationPortId!: string;

  @Type(() => Date)
  arrivalDate!: Date;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}
```

- [ ] **Step 2: Write UpdateCargoDto (PartialType)**

```typescript
// apps/api/src/cargos/dto/update-cargo.dto.ts
import { PartialType } from '@nestjs/mapped-types';
import { CreateCargoDto } from './create-cargo.dto.js';
import { IsEnum, IsOptional } from 'class-validator';
import { CargoStatus } from '@prisma/client';

export class UpdateCargoDto extends PartialType(CreateCargoDto) {
  @IsOptional()
  @IsEnum(CargoStatus)
  status?: CargoStatus;
}
```

- [ ] **Step 3: Write ListCargosDto (filters + pagination)**

Reuse the `toInt` transform pattern from `apps/api/src/ports/dto/list-ports.dto.ts`. Add filters: presentPort (string, port id), destinationPort (string), type (CargoType enum), minWeight, maxWeight, fromDate, toDate, status (CargoStatus enum, default OPEN), page, limit.

- [ ] **Step 4: Write CargosService**

Implement: `create(userId, dto)`, `findAll(query)` (with filters, pagination, returns `{ data, total, page, limit }`), `findOne(id, userId?)` (returns cargo with ports + owner username; if status !== OPEN and requester is not owner/admin → 404), `update(id, userId, dto)` (ownership check → 403 if not owner), `cancel(id, userId)` (set status to CANCELLED, idempotent).

Owner filter: when `query.owner === 'me'` and userId provided, filter by ownerId and include all statuses.

- [ ] **Step 5: Write CargosController**

```typescript
@Controller('cargos')
export class CargosController {
  @Post() @Roles(Role.CARGO_OWNER, Role.BROKER) ... // wait, BROKER is deferred
```

Actually, per decision #1, only CARGO_OWNER can post cargo. Remove BROKER.

```typescript
  @Post() // auth (global guard), @Roles(Role.CARGO_OWNER)
  @Get() @Public()
  @Get(':id') @Public()
  @Patch(':id') // auth, owner check in service
  @Delete(':id') // auth, owner check in service
```

Wait — global guard is JwtAuthGuard + RolesGuard. @Roles on POST restricts to CARGO_OWNER. PATCH/DELETE don't need @Roles (any authenticated user can attempt, service checks ownership). But we might want to restrict to CARGO_OWNER for PATCH/DELETE too. Let me add @Roles(Role.CARGO_OWNER) on those and let the service handle the "is this YOUR cargo" check.

Actually, a broker can't post in M1, and only the owner can edit. So @Roles(Role.CARGO_OWNER) on POST/PATCH/DELETE is correct. The service still checks ownerId === user.id.

- [ ] **Step 6: Write CargosModule and register in AppModule**

- [ ] **Step 7: Write e2e tests**

Test cases:
- POST /cargos creates cargo (cargo owner) → 201
- POST /cargos by ship owner → 403
- POST /cargos by anonymous → 401
- POST /cargos with invalid port → 400
- POST /cargos with past arrival date → 400
- GET /cargos returns list with envelope { data, total, page, limit }
- GET /cargos filters by presentPort, destinationPort, type, status
- GET /cargos/:id returns detail with ports + owner username
- GET /cargos/:id for cancelled cargo by anonymous → 404
- PATCH /cargos/:id by owner → 200 updated
- PATCH /cargos/:id by non-owner → 403
- DELETE /cargos/:id by owner → 200 (status CANCELLED)
- DELETE /cargos/:id idempotent → 200
- GET /cargos?owner=me (auth) → only owner's cargos including non-OPEN
- GET /cargos?owner=me (anonymous) → 401
- Validation: unknown fields → 400, missing required → 400

- [ ] **Step 8: Run tests + commit**

```bash
cd apps/api && DATABASE_URL=... JWT_... npm run test:e2e -- --config vitest.config.e2e.ts
```

---

### Task 3: Ship module — DTOs, service, controller, module, e2e tests

Mirror Task 2 for ships. Key differences:
- Fields: grossTonne, deadWeight, imo, type, presentPortId, destinationPortId (optional), departureDate, availableSpace, price (optional), status
- Filters: presentPort, destinationPort, type, minSpace, maxSpace, fromDate, toDate, status
- Roles: SHIP_OWNER for POST/PATCH/DELETE
- destinationPortId is optional (ship may not have a fixed destination)

**Files:** same pattern as cargos but in `apps/api/src/ships/`.

---

### Task 4: Register modules + update seed (optional)

- Modify: `apps/api/src/app.module.ts` — import CargosModule, ShipsModule
- Optional: add sample cargo/ship listings to seed (for dev/demo). Keep minimal (3-5 each).

---

### Task 5: Web — Types + Cargo store + Ship store

**Files:**
- Modify: `apps/web/src/types/api.ts` — add Cargo, Ship, CargoType, ShipType, CargoStatus, ShipStatus, CreateCargoPayload, CreateShipPayload, CargoFilters, ShipFilters, ListingResponse envelope
- Create: `apps/web/src/stores/cargo.ts` + `cargo.spec.ts`
- Create: `apps/web/src/stores/ship.ts` + `ship.spec.ts`
- Modify: `apps/web/src/api/client.ts` — add `cargosApi` and `shipsApi`

---

### Task 6: Web — Cargo views + components

**Files:**
- Create: `apps/web/src/views/CargoListView.vue`
- Create: `apps/web/src/views/CargoDetailView.vue`
- Create: `apps/web/src/views/CargoCreateView.vue`
- Create: `apps/web/src/views/CargoEditView.vue`
- Create: `apps/web/src/components/ListingCard.vue`
- Create: `apps/web/src/components/FilterBar.vue`
- Create: `apps/web/src/components/PortSelect.vue`
- Create: `apps/web/src/components/StatusBadge.vue`
- Create: `apps/web/src/components/ScorePending.vue`

---

### Task 7: Web — Ship views + components

Mirror Task 6 for ships.

---

### Task 8: Web — My listings view + router + nav updates

**Files:**
- Create: `apps/web/src/views/MyListingsView.vue`
- Modify: `apps/web/src/router/index.ts` — add routes
- Modify: `apps/web/src/components/AppHeader.vue` — add nav links

---

### Task 9: Web — Playwright smoke for cargo flow

**Files:**
- Create: `apps/web/e2e/cargo-smoke.spec.ts`

---

### Task 10: CI + Docker verification

- Verify CI workflow includes new modules (no changes needed, npm ci handles it).
- Verify docker compose still builds and runs.
- Run full test suite.

---

Let me write this as a proper plan document now. I'll be thorough but concise.

Actually, this is getting very long. Let me write it to the file. I'll follow the M0 plan format closely.<|end|><|start|> viewType <|constrain|>xml<|message|><rfl:parameter name="content">
# Shortcut v2 — M1 Marketplace Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the marketplace core — cargo and ship-capacity listings with CRUD, filters, browse/detail UI, and a placeholder for optimizer scores — on top of the M0 foundation.

**Architecture:** Two new NestJS modules (`cargos`, `ships`) with Prisma models, DTOs, services, controllers, and e2e tests, mirroring the existing `ports`/`users` patterns. Vue 3 views + Pinia stores for browse/create/edit/detail, reusing M0 components. MatchScore table created but not populated (M4). Bidding, messaging, ratings deferred to M2/M3.

**Tech Stack:** Node 20, NestJS 10, Prisma 5, PostgreSQL 16, Vue 3, Vite 5, Pinia, Vue Router, Tailwind v4, Vitest, Playwright, Docker Compose.

**Spec:** `docs/superpowers/specs/2026-11-16-shortcut-v2-m1-marketplace-design.md`

**Scope note:** This plan covers **Milestone M1 only**. Bidding (M2), messaging/ratings (M3), optimizer (M4), trust/polish (M5) are separate plans.

## Global Constraints

- Node 20 LTS; Postgres 16, Redis 7.
- Passwords hashed with bcrypt cost ≥ 12 (inherited from M0).
- JWT access TTL 15m, refresh TTL 7d, rotated on use, stored hashed.
- All inputs validated via DTOs (class-validator) on API.
- Prisma for all DB access — no raw SQL string interpolation.
- RBAC: every route guarded; ownership checks on mutations.
- Docker Compose must bring up the full stack with `docker compose up`.
- Tests required for each task before commit (TDD).
- **UI must be modern and sleek:** Tailwind + maritime palette (ink/navy + sea-teal + sand), light + dark mode, 8px spacing, 12–16px radii, soft shadows, purposeful 150–250ms motion, mobile-first (usable at 360px), Lighthouse a11y ≥ 90. No Bootstrap/jQuery.
- **Email/username normalized** (lowercase + trim) on write and lookup (M0 fix).

## Review Focus

- Ownership checks: a user must not read/mutate another user's listing. Only the owner can edit/delete.
- Role gating: Cargo Owners post cargo, Ship Owners post ship capacity. Brokers cannot post in M1.
- Filter correctness: port filters, weight/space ranges, date ranges, status filter must return correct subsets and not leak non-OPEN listings to anonymous users.
- Pagination contract: `{ data, total, page, limit }` envelope for cargos/ships. Must be consistent between API and web.
- Status transitions: OPEN↔CLOSED toggle, OPEN→CANCELLED terminal. CANCELLED is not reversible. DELETE = soft cancel.
- Public detail: `ownerId` exposed (cuid, not PII) for ownership detection; non-OPEN listings return 404 to anonymous users.
- MatchScore: table created but not populated; web shows "Score pending" placeholder. No API endpoint in M1.

---

### Task 1: Prisma schema — Cargo, Ship, MatchScore models + enums

**Files:**
- Modify: `apps/api/prisma/schema.prisma`

**Interfaces:**
- Produces: `Cargo`, `Ship`, `MatchScore` models; `CargoType`, `ShipType`, `CargoStatus`, `ShipStatus` enums; Prisma Client types. Relations on `User` and `Port`.

- [ ] **Step 1: Add enums, models, and relations to schema**

Add to `User` model:
```prisma
  cargos  Cargo[] @relation("CargoOwner")
  ships   Ship[]  @relation("ShipOwner")
```

Add to `Port` model:
```prisma
  cargoPresent      Cargo[] @relation("CargoPresentPort")
  cargoDestination  Cargo[] @relation("CargoDestinationPort")
  shipPresent       Ship[]  @relation("ShipPresentPort")
  shipDestination   Ship[]  @relation("ShipDestinationPort")
```

Add new enums and models (see spec §7 for full field definitions):
- `CargoType` enum: BULK, GENERAL_CARGO, CONTAINER, LIQUID, OTHER
- `ShipType` enum: BULK_CARRIER, GENERAL_CARGO, CONTAINER, TANKER, OTHER
- `CargoStatus` enum: OPEN, CLOSED, CANCELLED
- `ShipStatus` enum: OPEN, CLOSED, CANCELLED
- `Cargo` model (owner, weight, volume, density, type, presentPort, destinationPort, arrivalDate, status, description, timestamps, matchScores)
- `Ship` model (owner, grossTonne, deadWeight, imo, type, presentPort, destinationPort?, departureDate, availableSpace, price?, status, timestamps, matchScores)
- `MatchScore` model (cargoId, shipId, utilizationPct, co2KgPerTonneMile, ballastAvoided, suggestedSpeedKnots, confidence, explanation, computedAt, createdAt; unique on cargoId+shipId)

- [ ] **Step 2: Run migration**

```bash
cd apps/api
DATABASE_URL=postgresql://shortcut:shortcut@localhost:5433/shortcut npx prisma migrate dev --name m1_marketplace
npx prisma generate
```

Expected: migration created, Prisma Client regenerated.

- [ ] **Step 3: Verify migration**

```bash
DATABASE_URL=postgresql://shortcut:shortcut@localhost:5433/shortcut npx prisma migrate status
```

Expected: "Database schema is up to date!"

- [ ] **Step 4: Commit**

```bash
git add apps/api/prisma/
git commit -m "feat(api): add Cargo, Ship, MatchScore models + enums for M1"
```

---

### Task 2: Cargo module — DTOs, service, controller, module, e2e tests

**Files:**
- Create: `apps/api/src/cargos/dto/create-cargo.dto.ts`
- Create: `apps/api/src/cargos/dto/update-cargo.dto.ts`
- Create: `apps/api/src/cargos/dto/list-cargos.dto.ts`
- Create: `apps/api/src/cargos/cargos.service.ts`
- Create: `apps/api/src/cargos/cargos.controller.ts`
- Create: `apps/api/src/cargos/cargos.module.ts`
- Create: `apps/api/src/cargos/cargos.e2e-spec.ts`
- Modify: `apps/api/src/app.module.ts`

**Interfaces:**
- Consumes: `PrismaService`, `Port` model, `User`/`Role` from Prisma, `@CurrentUser`, `@Public`, `@Roles` decorators, global `JwtAuthGuard`/`RolesGuard`.
- Produces: `CargosService` (create, findAll, findOne, update, cancel), `CargosController` (POST/GET/GET:id/PATCH/DELETE), `CreateCargoDto`, `UpdateCargoDto`, `ListCargosDto`. Response shape: `{ id, ownerId, weight, volume, density, type, presentPort: {id,name,country}, destinationPort: {id,name,country}, arrivalDate, status, description, createdAt, updatedAt }`. List response: `{ data: Cargo[], total, page, limit }`.

- [ ] **Step 1: Write CreateCargoDto**

Fields: weight (string, decimal, min 0.001), volume (optional, decimal, min 0), density (optional, decimal, min 0), type (CargoType enum), presentPortId (string), destinationPortId (string), arrivalDate (date, future), description (optional, string, max 2000).

- [ ] **Step 2: Write UpdateCargoDto**

PartialType of CreateCargoDto + optional status (CargoStatus enum). arrivalDate not revalidated on PATCH (decision #6).

- [ ] **Step 3: Write ListCargosDto**

Filters: presentPort (string, port id), destinationPort (string), type (CargoType enum, optional), minWeight, maxWeight, fromDate, toDate, status (CargoStatus enum, default OPEN), owner (optional string 'me'), page (int, default 1, max 10000), limit (int, default 20, max 100). Reuse `toInt` transform from ports DTO.

- [ ] **Step 4: Write CargosService**

Methods:
- `create(userId, dto)`: validate ports exist (Prisma will throw P2003 on bad FK), create cargo. Return with ports included.
- `findAll(query, userId?)`: build where clause from filters. If `owner === 'me'`, require userId (throw Unauthorized if missing), filter by ownerId, include all statuses (unless status explicitly provided). Otherwise filter status = OPEN (default). Paginate. Return `{ data, total, page, limit }`.
- `findOne(id, userId?)`: find cargo with ports + owner username. If not found → 404. If status !== OPEN and requester is not owner and not admin → 404. Return cargo.
- `update(id, userId, dto)`: find cargo, check ownership (ownerId === userId) → 403 if not. Apply partial update. Return updated.
- `cancel(id, userId)`: find cargo, check ownership → 403 if not. Set status = CANCELLED. Idempotent (if already CANCELLED, return 200). Return cargo.

- [ ] **Step 5: Write CargosController**

```typescript
@Controller('cargos')
export class CargosController {
  @Post() @Roles(Role.CARGO_OWNER)  // auth via global guard
  @Get() @Public()
  @Get(':id') @Public()
  @Patch(':id') @Roles(Role.CARGO_OWNER)
  @Delete(':id') @Roles(Role.CARGO_OWNER)
}
```

DELETE returns 200 with the updated cargo (status CANCELLED).

- [ ] **Step 6: Write CargosModule and register in AppModule**

- [ ] **Step 7: Write e2e tests**

Test cases (see spec §9 for full list):
- Create: cargo owner → 201; ship owner → 403; anonymous → 401; invalid port → 400; past arrival date → 400; unknown field → 400.
- List: envelope shape; filters by presentPort, destinationPort, type, status; pagination; owner=me requires auth.
- Detail: public read of OPEN cargo; 404 for cancelled cargo by anonymous; owner can read own cancelled cargo.
- Update: owner → 200; non-owner → 403.
- Cancel: owner → 200 (status CANCELLED); idempotent → 200; non-owner → 403.

- [ ] **Step 8: Run e2e tests + commit**

```bash
cd apps/api && DATABASE_URL=postgresql://shortcut:shortcut@localhost:5433/shortcut_test JWT_ACCESS_SECRET=test-access JWT_REFRESH_SECRET=test-refresh NODE_ENV=test npm run test:e2e
```

Expected: all new + existing e2e tests pass.

```bash
git add apps/api/src/cargos/ apps/api/src/app.module.ts
git commit -m "feat(api): cargo listings CRUD with filters and ownership"
```

---

### Task 3: Ship module — DTOs, service, controller, module, e2e tests

Mirror Task 2 for ships. Key differences:
- Fields: grossTonne, deadWeight, imo (optional), type, presentPortId, destinationPortId (optional), departureDate, availableSpace, price (optional), status
- Filters: presentPort, destinationPort, type, minSpace, maxSpace, fromDate, toDate, status, owner
- Roles: SHIP_OWNER for POST/PATCH/DELETE
- destinationPortId is optional (ship may not have a fixed destination)
- `availableSpace` must be ≤ `deadWeight`

**Files:** same pattern as cargos but in `apps/api/src/ships/`.

- [ ] **Step 1-7: Same structure as Task 2, adapted for ships**
- [ ] **Step 8: Run e2e tests + commit**

```bash
git commit -m "feat(api): ship capacity listings CRUD with filters and ownership"
```

---

### Task 4: Register modules + update seed

**Files:**
- Modify: `apps/api/src/app.module.ts`
- Modify: `apps/api/prisma/seed.ts` (add 3-5 sample cargos + ships for dev/demo)

**Interfaces:**
- Consumes: CargosModule, ShipsModule from Tasks 2-3.

- [ ] **Step 1: Register modules in AppModule**

- [ ] **Step 2: Add sample listings to seed (optional, for dev/demo)**

Create 3 cargo listings and 3 ship listings referencing seeded ports and a demo user. Use `createMany` with `skipDuplicates`.

- [ ] **Step 3: Run migration + seed + verify**

```bash
cd apps/api && DATABASE_URL=postgresql://shortcut:shortcut@localhost:5433/shortcut npx prisma migrate deploy && npx prisma db seed
```

- [ ] **Step 4: Commit**

```bash
git commit -m "feat(api): register cargo/ship modules, seed sample listings"
```

---

### Task 5: Web — Types + Cargo store + Ship store

**Files:**
- Modify: `apps/web/src/types/api.ts`
- Create: `apps/web/src/stores/cargo.ts`
- Create: `apps/web/src/stores/cargo.spec.ts`
- Create: `apps/web/src/stores/ship.ts`
- Create: `apps/web/src/stores/ship.spec.ts`
- Modify: `apps/web/src/api/client.ts`

**Interfaces:**
- Consumes: `Me`, `Port`, `Role` types from `types/api.ts`; `api` axios instance.
- Produces: `Cargo`, `Ship`, `CargoType`, `ShipType`, `CargoStatus`, `ShipStatus`, `CreateCargoPayload`, `CreateShipPayload`, `CargoFilters`, `ShipFilters`, `ListingResponse<T>` types; `useCargoStore`, `useShipStore` Pinia stores; `cargosApi`, `shipsApi` API helpers.

- [ ] **Step 1: Add types to `types/api.ts`**

Cargo, Ship, enums, payload types, filter types, `ListingResponse<T> = { data: T[]; total: number; page: number; limit: number }`.

- [ ] **Step 2: Add API helpers to `client.ts`**

`cargosApi`: list(filters), get(id), create(payload), update(id, patch), cancel(id).
`shipsApi`: same pattern.

- [ ] **Step 3: Write cargo store + tests**

Store: `items`, `total`, `page`, `limit`, `loading`, `error`, `current` (detail). Actions: `fetchList(filters)`, `fetchOne(id)`, `create(payload)`, `update(id, patch)`, `cancel(id)`, `clearCurrent()`.

Tests: fetch list success/error, fetch one, create success/error, update, cancel, filter application.

- [ ] **Step 4: Write ship store + tests**

Mirror cargo store.

- [ ] **Step 5: Run tests + commit**

```bash
npm run test --workspace apps/web
git commit -m "feat(web): cargo and ship stores with typed API helpers"
```

---

### Task 6: Web — Cargo views + components

**Files:**
- Create: `apps/web/src/views/CargoListView.vue`
- Create: `apps/web/src/views/CargoDetailView.vue`
- Create: `apps/web/src/views/CargoCreateView.vue`
- Create: `apps/web/src/views/CargoEditView.vue`
- Create: `apps/web/src/components/ListingCard.vue`
- Create: `apps/web/src/components/FilterBar.vue`
- Create: `apps/web/src/components/PortSelect.vue`
- Create: `apps/web/src/components/StatusBadge.vue`
- Create: `apps/web/src/components/ScorePending.vue`

**Interfaces:**
- Consumes: `useCargoStore`, `useAuthStore`, `usePortsStore` (or fetch ports inline), types from `types/api.ts`, M0 components (BaseButton, BaseCard, BaseInput, BaseSelect, FormField, SkeletonBlock, Toast).
- Produces: cargo views wired to router; reusable components for ship views (Task 7).

- [ ] **Step 1: Write PortSelect component**

Dropdown of ports (reuse CountrySelect combobox pattern). Props: `modelValue` (port id), `label`. Emits `update:modelValue`. Fetches ports from store or accepts `ports` prop.

- [ ] **Step 2: Write StatusBadge component**

Pill showing OPEN/CLOSED/CANCELLED with appropriate color (success/warning/muted).

- [ ] **Step 3: Write ListingCard component**

Card showing: type icon, origin → destination, weight/space, date, status badge, "Score pending" placeholder. Clickable (links to detail). Props: `listing` (Cargo | Ship), `type` ('cargo' | 'ship').

- [ ] **Step 4: Write FilterBar component**

Filters: present port select, destination port select, type select, min/max weight (or space), from/to date, status select. Emits `update:filters` and `search`.

- [ ] **Step 5: Write ScorePending component**

Small inline badge: "Score pending" with muted styling and tooltip "Optimizer scores will appear here."

- [ ] **Step 6: Write CargoListView**

Browse page: FilterBar + grid of ListingCards + pagination + skeleton loading + empty state. "Post cargo" button for cargo owners.

- [ ] **Step 7: Write CargoDetailView**

Detail page: full cargo info, ports, dates, weight, type, description, status, owner username, "Score pending" placeholder, Edit/Cancel buttons if owner.

- [ ] **Step 8: Write CargoCreateView**

Form: weight, volume, density, type select, origin port select, destination port select, arrival date, description. Validation (required fields, future date). Submit → create → redirect to detail.

- [ ] **Step 9: Write CargoEditView**

Pre-filled form. Submit → update → redirect to detail. Cancel button resets form.

- [ ] **Step 10: Run tests + commit**

```bash
npm run test --workspace apps/web
npm run build --workspace apps/web
git commit -m "feat(web): cargo listings, detail, create, edit views"
```

---

### Task 7: Web — Ship views + components

Mirror Task 6 for ships. Key differences:
- Fields: grossTonne, deadWeight, imo, type, presentPort, destinationPort (optional), departureDate, availableSpace, price
- FilterBar adapts to ship fields (space instead of weight)
- ListingCard adapts to ship data

**Files:** same pattern as Task 6 but in ship views.

- [ ] **Step 1-9: Mirror Task 6 for ships**
- [ ] **Step 10: Run tests + commit**

```bash
git commit -m "feat(web): ship capacity listings, detail, create, edit views"
```

---

### Task 8: Web — My listings view + router + nav updates

**Files:**
- Create: `apps/web/src/views/MyListingsView.vue`
- Modify: `apps/web/src/router/index.ts`
- Modify: `apps/web/src/components/AppHeader.vue`

**Interfaces:**
- Consumes: `useCargoStore`, `useShipStore`, `useAuthStore`.
- Produces: `/my-listings` route (requiresAuth), nav links for Cargos, Ships, My Listings, Post cargo (cargo owners), Post capacity (ship owners).

- [ ] **Step 1: Write MyListingsView**

Tabs: "My cargo" and "My ships". Each shows the user's listings (including non-OPEN) with edit/cancel actions. Empty state with CTA.

- [ ] **Step 2: Update router**

Add routes: `/cargos`, `/cargos/:id`, `/cargos/new` (requiresAuth + role), `/cargos/:id/edit` (requiresAuth + role), `/ships` (same pattern), `/my-listings` (requiresAuth).

- [ ] **Step 3: Update AppHeader nav**

Add: Cargos, Ships links (always visible). Post cargo (cargo owners only). Post capacity (ship owners only). My listings (authenticated).

- [ ] **Step 4: Run tests + commit**

```bash
npm run test --workspace apps/web
npm run build --workspace apps/web
git commit -m "feat(web): my listings, router and nav for marketplace"
```

---

### Task 9: Web — Playwright smoke for cargo flow

**Files:**
- Create: `apps/web/e2e/cargo-smoke.spec.ts`

**Interfaces:**
- Consumes: running stack (api + web + db).

- [ ] **Step 1: Write smoke test**

Register as cargo owner → post a cargo (weight 100, type BULK, origin Rotterdam, destination Hamburg, arrival date +7 days) → verify it appears in cargo browse → view detail → edit description → verify update → cancel → verify status CANCELLED → logout.

- [ ] **Step 2: Run smoke test against local stack**

```bash
cd apps/web && E2E_BASE_URL=http://localhost:5173 npx playwright test e2e/cargo-smoke.spec.ts
```

Expected: 1 passed.

- [ ] **Step 3: Commit**

```bash
git commit -m "test(web): cargo listing smoke (create, browse, edit, cancel)"
```

---

### Task 10: CI + Docker verification

**Files:**
- Modify: `.github/workflows/ci.yml` (add cargo smoke to smoke job — already covered by Playwright test directory)
- No new files needed.

- [ ] **Step 1: Verify CI workflow covers new modules**

The existing CI runs `npm test --workspace apps/api` (unit) and `npm run test:e2e --workspace apps/api` (e2e). The cargo/ship e2e tests will be picked up automatically by `vitest.config.e2e.ts` glob `**/*.e2e-spec.ts`. No CI changes needed.

- [ ] **Step 2: Verify Docker build still works**

```bash
docker compose build
```

Expected: both images build successfully.

- [ ] **Step 3: Run full test suite**

```bash
npm run test --workspace apps/api && npm run test --workspace apps/web
```

Expected: all tests pass.

- [ ] **Step 4: Commit (if any changes)**

```bash
git commit -m "chore: verify M1 CI and Docker compatibility" --allow-empty
```

---

## Self-review notes (plan author)

- Spec coverage: M1 covers cargo/ship CRUD, filters, browse/detail UI, score placeholder. Bidding (M2), messaging (M3), optimizer (M4) deferred.
- Type consistency: `Cargo`, `Ship`, `CargoType`, `ShipType`, `CargoStatus`, `ShipStatus` defined in Task 1; consumed by Tasks 2-10.
- Review Focus items each have a test: ownership (Tasks 2-3 e2e), role gating (Tasks 2-3 e2e), filter correctness (Tasks 2-3 e2e), pagination contract (Tasks 2-3 e2e + Task 5 store tests), status transitions (Tasks 2-3 e2e), public detail (Tasks 2-3 e2e), MatchScore placeholder (Task 6 UI).
- Proportion: plan is ~350 lines for a spec of ~120 lines. Acceptable given the detailed DTO/service/component specs needed for TDD. Code blocks are signatures and test case lists, not full implementations.
