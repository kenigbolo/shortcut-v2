# Shortcut v2 — M0 Foundation

Short-sea freight matching: cargo owners, ship owners and brokers share one market with transparent utilization and CO₂ scores.

This repository is the **M0 foundation** milestone: monorepo, auth, profiles, ports, and the Vue 3 web app. Later milestones (optimizer, listings, matching, messaging, payments) are out of scope here.

## Stack

- **API:** NestJS 12 + Prisma 6 + PostgreSQL 16 + Redis 7 (Node 20)
- **Web:** Vue 3 + TypeScript + Vite + Tailwind v4 + Pinia + Vue Router
- **Auth:** JWT in httpOnly, SameSite=strict cookies, bcrypt (cost 12), refresh-token rotation with reuse detection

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
cp .env.example .env   # optional, defaults are dev-safe
docker compose up --build
```

- db `:5432` · redis `:6379` · api `:3000` · web `:5173`
- Migrations + seed (24 European short-sea ports) run automatically on API boot.

Port conflicts (e.g. another Postgres on 5432):

```bash
DB_PORT=5433 API_PORT=3100 WEB_PORT=5273 VITE_API_URL=http://localhost:3100 CORS_ORIGIN=http://localhost:5273 docker compose up --build
```

## Tests

```bash
npm test                              # all workspaces
npm run test --workspace apps/api     # unit (5) — requires a live Postgres *_test DB + JWT env vars
npm run test --workspace apps/web     # unit (89)
cd apps/web && npm run test:e2e      # Playwright smoke (needs a running stack)
```

## Environment

See `.env.example` (root) and `apps/api/.env.example`. Never commit `.env`.

## Layout

```
apps/
  api/   NestJS + Prisma
  web/   Vue 3 SPA
```

## License

Proprietary; see repository owner for licensing terms.
