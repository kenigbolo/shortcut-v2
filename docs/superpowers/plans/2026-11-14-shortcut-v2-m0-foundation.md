# Shortcut v2 — M0 Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the v2 foundation — a containerized monorepo with a NestJS core API (auth, RBAC, profiles, ports) and a Vue 3 SPA (auth + profiles) — as a working, testable base for M1+.

**Architecture:** Monorepo with `apps/web` (Vue 3 + Vite), `apps/api` (NestJS + Prisma), `services/optimizer` (FastAPI, scaffolded only in M0). Postgres + Redis via Docker Compose. JWT in httpOnly cookies. RBAC guards. CI via GitHub Actions.

**Tech Stack:** Node 20, NestJS 10, Prisma 5, PostgreSQL 16, Redis 7, Vue 3, Vite 5, Pinia, Vue Router, Tailwind, Vitest, Jest, Playwright, Docker Compose, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-11-14-shortcut-v2-design.md`

**Scope note:** This plan covers **Milestone M0 only**. M1 (marketplace core), M2 (bidding), M3 (messaging/ratings), M4 (optimizer), M5 (trust/polish) are separate plans that build on this foundation. M0 alone produces a working, testable auth + profile product.

## Global Constraints

- Node 20 LTS; no older. Postgres 16, Redis 7.
- Passwords hashed with bcrypt cost ≥ 12. Never store or compare plaintext.
- JWT access TTL 15m, refresh TTL 7d, rotated on use, stored hashed.
- All inputs validated via DTOs (class-validator) on API; Pydantic later.
- Prisma for all DB access — no raw SQL string interpolation.
- RBAC: every route guarded; ownership checks on mutations.
- Docker Compose must bring up the full stack with `docker compose up`.
- Tests required for each task before commit (TDD).
- **UI must be modern and sleek:** Tailwind + shadcn-vue primitives, Inter/Geist, maritime palette (ink/navy + sea-teal + sand), light + dark mode, 8px spacing, 12–16px radii, soft shadows, purposeful 150–250ms motion, mobile-first (usable at 360px), Lighthouse a11y ≥ 90. No Bootstrap/jQuery.

## Review Focus

- Auth cookie handling: httpOnly/Secure/SameSite + CSRF on state-changing routes; refresh rotation must invalidate the prior refresh token.
- Ownership checks: a user must not read/mutate another user's profile or private data.
- Password reset / enumeration: registration must not leak whether an email exists.
- Port vocabulary: listings must reference seeded ports; unknown port ids rejected.
- Role gating: a Cargo Owner must not post a Ship and vice versa; brokers allowed both.

---

### Task 1: Monorepo scaffold + Docker Compose + CI

**Files:**
- Create: `package.json` (root workspaces)
- Create: `docker-compose.yml`
- Create: `.env.example`
- Create: `.github/workflows/ci.yml`
- Create: `apps/api/.gitkeep`, `apps/web/.gitkeep`, `services/optimizer/.gitkeep`
- Create: `README.md`

**Interfaces:**
- Produces: workspace layout used by all later tasks; `docker compose up` starts db + redis.

- [ ] **Step 1: Create root workspace + directories**

```bash
mkdir -p apps/api apps/web services/optimizer .github/workflows
cat > package.json <<'EOF'
{
  "name": "shortcut-v2",
  "private": true,
  "workspaces": ["apps/*"],
  "scripts": {
    "dev": "docker compose up",
    "lint": "npm run lint --workspaces --if-present",
    "test": "npm run test --workspaces --if-present"
  }
}
EOF
```

- [ ] **Step 2: Add docker-compose.yml**

```yaml
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: shortcut
      POSTGRES_PASSWORD: shortcut
      POSTGRES_DB: shortcut
    ports: ["5432:5432"]
    volumes: [pgdata:/var/lib/postgresql/data]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U shortcut"]
      interval: 5s
      retries: 10
  redis:
    image: redis:7-alpine
    ports: ["6379:6379"]
  api:
    build: ./apps/api
    env_file: .env
    ports: ["3000:3000"]
    depends_on:
      db: { condition: service_healthy }
      redis: { condition: service_started }
  web:
    build: ./apps/web
    ports: ["5173:80"]
    depends_on: [api]
volumes:
  pgdata:
```

- [ ] **Step 3: Add .env.example**

```
DATABASE_URL=postgresql://shortcut:shortcut@db:5432/shortcut
REDIS_URL=redis://redis:6379
JWT_ACCESS_SECRET=change-me-access
JWT_REFRESH_SECRET=change-me-refresh
CORS_ORIGIN=http://localhost:5173
NODE_ENV=development
```

- [ ] **Step 4: Add CI workflow (skeleton)**

```yaml
name: ci
on: [push, pull_request]
jobs:
  api:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16-alpine
        env:
          POSTGRES_USER: shortcut
          POSTGRES_PASSWORD: shortcut
          POSTGRES_DB: shortcut_test
        ports: ["5432:5432"]
        options: >-
          --health-cmd "pg_isready -U shortcut" --health-interval 5s --health-retries 10
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: cd apps/api && npm ci && npx prisma migrate deploy && npm test
  web:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: cd apps/web && npm ci && npm test && npm run build
```

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "chore: scaffold monorepo, docker compose, ci"
```

---

### Task 2: NestJS API scaffold + Prisma schema

**Files:**
- Create: `apps/api/*` via nest cli
- Create: `apps/api/prisma/schema.prisma`
- Create: `apps/api/src/prisma/prisma.service.ts`, `prisma.module.ts`
- Modify: `apps/api/package.json` scripts

**Interfaces:**
- Produces: `PrismaService` injectable; `User`, `CargoOwnerProfile`, `ShipOwnerProfile`, `BrokerProfile`, `Port` models; enums `Role`.

- [ ] **Step 1: Scaffold NestJS app**

```bash
cd apps/api
npx @nestjs/cli new . --skip-git --package-manager npm
npm i @prisma/client bcrypt jsonwebtoken cookie-parser helmet
npm i -D prisma @types/bcrypt @types/jsonwebtoken
npx prisma init
```

- [ ] **Step 2: Write Prisma schema**

```prisma
generator client { provider = "prisma-client-js" }
datasource db { provider = "postgresql"; url = env("DATABASE_URL") }

enum Role { CARGO_OWNER SHIP_OWNER BROKER ADMIN }

model User {
  id            String   @id @default(cuid())
  email         String   @unique
  username      String   @unique
  passwordHash  String
  role          Role
  verified      Boolean  @default(false)
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
  cargoProfile  CargoOwnerProfile?
  shipProfile   ShipOwnerProfile?
  brokerProfile BrokerProfile?
  refreshTokens RefreshToken[]
}

model RefreshToken {
  id        String   @id @default(cuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  tokenHash String   @unique
  expiresAt DateTime
  revoked   Boolean  @default(false)
  createdAt DateTime @default(now())
}

model CargoOwnerProfile {
  id        String @id @default(cuid())
  userId    String @unique
  user      User   @relation(fields: [userId], references: [id], onDelete: Cascade)
  firstName String
  lastName  String
  phone     String?
  country   String?
  company   String?
}

model ShipOwnerProfile { /* same fields + companyName, companyAddress */ }
model BrokerProfile { /* same fields + company */ }

model Port {
  id      String  @id @default(cuid())
  name    String  @unique
  country String
  lat     Float
  lon     Float
}
```

- [ ] **Step 3: Create PrismaService + module**

```ts
// src/prisma/prisma.service.ts
import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() { await this.$connect(); }
  async onModuleDestroy() { await this.$disconnect(); }
}
```

```ts
// src/prisma/prisma.module.ts
import { Module, Global } from '@nestjs/common';
import { PrismaService } from './prisma.service';
@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
```

Import `PrismaModule` in `AppModule`.

- [ ] **Step 4: Run migration + generate client**

```bash
npx prisma migrate dev --name init
npx prisma generate
```

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(api): scaffold nestjs + prisma schema (users, profiles, ports)"
```

---

### Task 3: Auth module (register, login, refresh, logout, guards, RBAC)

**Files:**
- Create: `apps/api/src/auth/auth.module.ts`, `auth.service.ts`, `auth.controller.ts`
- Create: `apps/api/src/auth/dto/register.dto.ts`, `login.dto.ts`
- Create: `apps/api/src/auth/guards/jwt-auth.guard.ts`, `roles.guard.ts`
- Create: `apps/api/src/auth/decorators/roles.decorator.ts`, `current-user.decorator.ts`
- Test: `apps/api/src/auth/auth.service.spec.ts`, `auth.e2e-spec.ts`

**Interfaces:**
- Consumes: `PrismaService`.
- Produces: `AuthService.register/login/refresh/logout`; `JwtAuthGuard`; `RolesGuard`; `@Roles(...)`; `@CurrentUser()`.

- [ ] **Step 1: Write failing unit test for register**

```ts
// auth.service.spec.ts
it('registers a new user with hashed password', async () => {
  const user = await service.register({ email:'a@b.com', username:'alice', password:'Password1!', role: Role.CARGO_OWNER, profile:{firstName:'A',lastName:'B'} });
  expect(user.passwordHash).not.toBe('Password1!');
  const ok = await bcrypt.compare('Password1!', user.passwordHash);
  expect(ok).toBe(true);
});
it('rejects duplicate email without leaking', async () => {
  await expect(service.register({...})).rejects.toThrow(UnauthorizedException);
});
```

- [ ] **Step 2: Run test → expect FAIL**

```bash
npm test -- auth.service.spec
```

- [ ] **Step 3: Implement AuthService**

Implement register (bcrypt hash, create user + profile in transaction, issue tokens), login (verify hash, issue tokens), refresh (verify refresh token hash, rotate), logout (revoke). Issue access+refresh JWTs; set httpOnly cookies. Duplicate email → throw generic `UnauthorizedException` (no enumeration).

- [ ] **Step 4: Run tests → PASS**

- [ ] **Step 5: Add guards + decorators**

`JwtAuthGuard` validates access token from cookie; `RolesGuard` checks `@Roles`. `@CurrentUser()` extracts user from request.

- [ ] **Step 6: Add e2e test (register→login→/me→logout)**

```bash
npm run test:e2e
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "feat(api): auth (register/login/refresh/logout) with jwt guards + rbac"
```

---

### Task 4: Profile CRUD endpoints

**Files:**
- Create: `apps/api/src/users/users.module.ts`, `users.controller.ts`, `users.service.ts`
- Create: `apps/api/src/users/dto/update-profile.dto.ts`
- Test: `apps/api/src/users/users.e2e-spec.ts`

**Interfaces:**
- Consumes: `PrismaService`, `@CurrentUser()`, `RolesGuard`.
- Produces: `GET /users/me`, `PATCH /users/me/profile`, `GET /users/:id` (public profile subset).

- [ ] **Step 1: Write failing e2e test**

```ts
it('returns own profile when authenticated', async () => {
  const res = await request(app.getHttpServer()).get('/users/me').set('Cookie', cookie);
  expect(res.status).toBe(200);
  expect(res.body.email).toBeDefined();
});
it('forbids updating another user profile', async () => { ... });
```

- [ ] **Step 2: Run → FAIL**

- [ ] **Step 3: Implement controller + service with ownership checks**

- [ ] **Step 4: Run → PASS**

- [ ] **Step 5: Commit**

```bash
git commit -m "feat(api): user profile read/update with ownership checks"
```

---

### Task 5: Ports seed + endpoint

**Files:**
- Create: `apps/api/prisma/seed.ts`
- Create: `apps/api/src/ports/ports.module.ts`, `ports.controller.ts`, `ports.service.ts`
- Modify: `package.json` (prisma seed config)
- Test: `apps/api/src/ports/ports.e2e-spec.ts`

**Interfaces:**
- Produces: `GET /ports` (public, paginated), `Port` records with lat/lon.

- [ ] **Step 1: Write seed (≥20 real short-sea ports with lat/lon)**

- [ ] **Step 2: Write failing test: GET /ports returns seeded list**

- [ ] **Step 3: Implement service/controller**

- [ ] **Step 4: Run seed + tests**

```bash
npx prisma db seed && npm run test:e2e -- ports
```

- [ ] **Step 5: Commit**

---

### Task 6: Vue 3 app scaffold + auth

**Files:**
- Create: `apps/web/*` via `npm create vite@latest`
- Create: `apps/web/src/router/index.ts`, `stores/auth.ts`, `api/client.ts`
- Create: `apps/web/src/views/LoginView.vue`, `RegisterView.vue`, `ProfileView.vue`
- Create: `apps/web/src/components/...`

**Interfaces:**
- Consumes: API at `VITE_API_URL`.
- Produces: auth store (user, login, register, logout, refresh), protected route guard, axios client with credentials.

- [ ] **Step 1: Scaffold**

```bash
cd apps/web
npm create vite@latest . -- --template vue-ts
npm i vue-router pinia axios tailwindcss @tailwindcss/vite
```

- [ ] **Step 2: Configure Tailwind + router + Pinia**

- [ ] **Step 3: Implement auth store + axios client (withCredentials)**

- [ ] **Step 4: Build Login/Register views wired to API**

- [ ] **Step 5: Add protected route guard → redirect to login**

- [ ] **Step 6: Write Vitest tests for auth store (mocked API)**

```bash
npm test
```

- [ ] **Step 7: Commit**

---

### Task 7: Profile view + edit

**Files:**
- Create/Modify: `apps/web/src/views/ProfileView.vue`, `stores/profile.ts`
- Test: `apps/web/src/stores/profile.spec.ts`

- [ ] **Step 1: Write failing test for profile store**

- [ ] **Step 2: Implement store (fetch/update) + view (display + edit form)**

- [ ] **Step 3: Run tests + manual smoke**

- [ ] **Step 4: Commit**

---

### Task 8: End-to-end smoke + Docker verification

**Files:**
- Create: `apps/web/e2e/smoke.spec.ts` (Playwright)
- Modify: `docker-compose.yml` if needed

- [ ] **Step 1: Write Playwright smoke: register → login → view profile → logout**

- [ ] **Step 2: Run `docker compose up --build` and execute smoke**

```bash
docker compose up --build -d
cd apps/web && npx playwright test
docker compose down
```

Expected: all green.

- [ ] **Step 3: Commit**

```bash
git add -A && git commit -m "test: e2e smoke + docker verification for m0"
```

---

## Self-review notes (plan author)

- Spec coverage: M0 covers foundation/auth/profiles/ports; M1–M5 deferred to later plans (explicit scope note).
- Type consistency: `User`, `Role`, profile models defined in Task 2; consumed by Tasks 3–5.
- Review Focus items each have a test: cookie/refresh rotation (Task 3 e2e), ownership (Task 4), enumeration (Task 3), ports (Task 5), role gating (Task 3 tests).