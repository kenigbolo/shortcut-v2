# Shortcut v2

Foundation for Shortcut v2 — a containerized monorepo with a NestJS core API (auth, RBAC, profiles, ports) and a Vue 3 SPA.

## Stack

- Node 20, NestJS 10, Prisma 5, PostgreSQL 16, Redis 7
- Vue 3, Vite 5, Pinia, Vue Router, Tailwind
- Docker Compose, GitHub Actions

## Layout

```
apps/api/        # NestJS API
apps/web/        # Vue 3 SPA
services/optimizer/  # FastAPI optimizer (scaffolded only in M0)
```

## Quick start

```bash
cp .env.example .env
docker compose up --build
```

- API: http://localhost:3000
- Web: http://localhost:5173
- Postgres: localhost:5432
- Redis: localhost:6379

## Scripts

```bash
npm run dev    # docker compose up
npm run lint   # lint all workspaces
npm run test   # test all workspaces
```

## Development

Each app lives in `apps/*` and is an npm workspace. Install dependencies per app, then run from the workspace directory.
