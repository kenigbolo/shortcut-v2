# Shortcut v2 — M1 Marketplace Core

Short-sea freight matching: cargo owners, ship owners and brokers share one market with transparent utilization and CO₂ scores.

This repository is at the **M1 marketplace core** milestone: M0's auth, profiles and ports plus cargo and ship-capacity listings. Owners create, edit, view and cancel listings; everyone can browse and filter them; owners manage their own listings from `/my-listings`. Detail pages show a static **“Score pending”** placeholder. Bidding, messaging and optimizer scoring are deferred (M2–M4), as are broker-posted listings, payments and document upload.

## Stack

- **API:** NestJS 12 + Prisma 6 + PostgreSQL 16 + Redis 7 (Node 20)
- **Web:** Vue 3 + TypeScript + Vite + Tailwind v4 + Pinia + Vue Router
- **Auth:** JWT in httpOnly, SameSite=strict cookies, bcrypt (cost 12), refresh-token rotation with reuse detection

## M1 API

This README and [`docs/superpowers/specs/2026-11-16-shortcut-v2-m1-marketplace-design.md`](docs/superpowers/specs/2026-11-16-shortcut-v2-m1-marketplace-design.md) are the API documentation; there is no Swagger/OpenAPI in M1.

- `GET /cargos` and `GET /ships` — public, paginated (`{ data, total, page, limit }`). Filters: `presentPort`, `destinationPort`, `type`, date range (`fromDate`/`toDate`), `status` (default `OPEN`), plus `minWeight`/`maxWeight` for cargos and `minSpace`/`maxSpace` for ships. `owner=me` returns the caller's listings and requires auth.
- `GET /cargos/:id` and `GET /ships/:id` — public detail (includes `ownerId` so the UI can detect the owner).
- `POST /cargos` (CARGO_OWNER) and `POST /ships` (SHIP_OWNER), plus `PATCH /:id` and `DELETE /:id` on both resources — authenticated, role-gated and owner-only. `DELETE` soft-cancels (`status=CANCELLED`) and is idempotent.
- Public browse only exposes `OPEN` listings; `CLOSED`/`CANCELLED` listings return 404 to anyone except their owner or an admin. Use `owner=me` to see your own non-OPEN listings.
- `GET /ports` — public port list (bare array, pagination supported; M0-compatible).

## Web routes

- `/cargos`, `/ships` — browse with filter bar and pagination
- `/cargos/:id`, `/ships/:id` — detail with “Score pending” placeholder
- `/cargos/new`, `/ships/new` — role-gated create forms
- `/cargos/:id/edit`, `/ships/:id/edit` — owner-only edit
- `/my-listings` — signed-in owner's cargos and ships
- M0 routes remain: `/`, `/ports`, `/profile`, `/u/:id`, `/login`, `/register`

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
```

Open http://localhost:5173.

## Full stack via Docker

```bash
cp .env.example .env   # required — set JWT secrets before booting the API
docker compose up --build
```

- db `:5432` · redis `:6379` · api `:3000` · web `:5173`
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
npm test                              # all workspace unit suites (8 API + 215 web)
npm run test --workspace apps/api     # unit (8) — requires a live Postgres *_test DB + JWT env vars
npm run test:e2e --workspace apps/api # e2e (148) — same env; picks up cargo/ship specs automatically
npm run test --workspace apps/web     # unit (215)
npm run build --workspace apps/web    # type-check + production build
cd apps/web && npm run test:e2e       # 2 Playwright smoke specs, needs a running stack
```

CI runs API build/unit/e2e and web unit/build on every push or PR. The smoke job starts the Compose stack and runs every spec in `apps/web/e2e/` (currently the generic smoke and cargo smoke).

## Environment

See the root `.env.example`; copy it to `apps/api/.env` for local API runs as shown above. Never commit `.env`.

## Layout

```
apps/
  api/   NestJS + Prisma
  web/   Vue 3 SPA
```

## License

Proprietary; see repository owner for licensing terms.
