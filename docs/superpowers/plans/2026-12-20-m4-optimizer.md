# M4 Optimizer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an explainable cargo↔ship optimizer (FastAPI) and surface ranked match recommendations with "score pending" fallback on listing detail pages.

**Architecture:** New stateless FastAPI `apps/optimizer` computes deterministic scores from listing/port lat-lon inputs. NestJS `optimizer` module calls it on demand, upserts `MatchScore` rows, and exposes listing match endpoints. Vue detail pages fetch and render ranked recommendations.

**Tech Stack:** Python FastAPI + pytest, NestJS 11 + Prisma/Postgres + Vitest/Supertest, Vue 3 + Pinia + Vitest.

**Spec:** `docs/superpowers/specs/2026-12-20-m4-optimizer-design.md`

## Global Constraints

- No Redis/BullMQ/worker/Socket.IO. REST-only integration (NestJS HTTP -> optimizer).
- Optimizer is stateless (no DB). NestJS owns persistence/auth/ownership.
- Fallback required: optimizer down/timeout => endpoint still returns listings context with `score: null` / pending state (no 500 for whole detail page).
- Keep existing auth/cookies/CORS behavior unchanged.
- TDD for each behavior.

## Review Focus

- Optimizer unavailable must degrade to pending/null scores (not fail the Nest matches endpoint) — API tests mock client failure.
- Score/batch must be deterministic for same input and include explanation — pytest golden fixtures.
- Nest upsert must key on `(cargoId, shipId)` and not create duplicates — e2e/service test.
- Web must render pending/empty/error states and not crash when scores are null.

---

## File Structure

- Create: `apps/optimizer/pyproject.toml`, `apps/optimizer/app/main.py`, `apps/optimizer/app/scoring.py`, `apps/optimizer/app/schemas.py`, `apps/optimizer/tests/test_scoring.py`, `apps/optimizer/tests/test_api.py`, `apps/optimizer/Dockerfile`, `apps/optimizer/README.md`.
- Modify: `docker-compose.yml` (add optimizer service), `.github/workflows/ci.yml` (optimizer tests job).
- Create: `apps/api/src/optimizer/optimizer.module.ts`, `apps/api/src/optimizer/optimizer.client.ts`, `apps/api/src/optimizer/optimizer.service.ts`, `apps/api/src/optimizer/optimizer.types.ts`.
- Modify: `apps/api/src/app.module.ts`, `apps/api/src/cargos/cargos.controller.ts`, `apps/api/src/cargos/cargos.service.ts`, `apps/api/src/ships/ships.controller.ts`, `apps/api/src/ships/ships.service.ts` (add match endpoints/methods).
- Create: `apps/api/src/optimizer/optimizer.e2e-spec.ts` (or matches e2e in cargos/ships specs).
- Modify: `apps/web/src/types/api.ts`, `apps/web/src/api/client.ts`.
- Create: `apps/web/src/stores/matches.ts`, `apps/web/src/stores/matches.spec.ts`, `apps/web/src/components/MatchRecommendations.vue`, `apps/web/src/components/MatchRecommendations.spec.ts`.
- Modify: `apps/web/src/views/CargoDetailView.vue`, `apps/web/src/views/ShipDetailView.vue` (+ specs).
- Modify: `README.md`.

### Task 1: FastAPI optimizer service

**Files:**
- Create: `apps/optimizer/pyproject.toml`
- Create: `apps/optimizer/app/__init__.py`
- Create: `apps/optimizer/app/schemas.py`
- Create: `apps/optimizer/app/scoring.py`
- Create: `apps/optimizer/app/main.py`
- Create: `apps/optimizer/tests/__init__.py`
- Create: `apps/optimizer/tests/test_scoring.py`
- Create: `apps/optimizer/tests/test_api.py`
- Create: `apps/optimizer/Dockerfile`

**Interfaces:**
- `POST /v1/score` body `{ cargo: CargoInput, ship: ShipInput }` => `ScoreResult`.
- `POST /v1/score/batch` body `{ kind: "cargo"|"ship", listing: CargoInput|ShipInput, candidates: ShipInput[]|CargoInput[] }` => `{ results: ScoreResult[] }` ranked best-first.
- `CargoInput`: `{ id: str, weight: float, volume: float|None, presentPort: PortInput, destinationPort: PortInput, arrivalDate: str|None }`.
- `ShipInput`: `{ id: str, availableSpace: float, deadWeight: float|None, presentPort: PortInput, destinationPort: PortInput|None, departureDate: str|None }`.
- `PortInput`: `{ name: str, lat: float, lon: float }`.
- `ScoreResult`: `{ cargoId: str, shipId: str, utilizationPct: float, ballastNm: float, co2KgPerTonneMile: float, suggestedSpeedKnots: float, confidence: float, explanation: str }`.

- [ ] **Step 1: Write failing pytest tests**
  - `test_scoring.py`: deterministic result for fixed cargo/ship; utilization 100% capped; explanation contains "utilization" and a distance/speed fact; confidence < 1 when volume/destination missing.
  - `test_api.py`: `POST /v1/score` returns 200 + expected keys; `POST /v1/score/batch` ranks higher-utilization candidate first.

- [ ] **Step 2: Run tests to verify RED**
  Run: `cd apps/optimizer && python3 -m pytest -q` (or `uv run pytest -q` if using uv)
  Expected: FAIL (module missing).

- [ ] **Step 3: Implement minimal service**
  - `scoring.py`: haversine_nm(lat1,lon1,lat2,lon2); score(cargo, ship) computes utilization (`min(cargo.weight/ship.availableSpace,1)*100`), ballastNm (ship.presentPort -> cargo.presentPort), suggestedSpeedKnots (14.0 default; 12.0 if long ballast), co2KgPerTonneMile simple formula, confidence based on missing optional fields, explanation string.
  - `schemas.py`: Pydantic models matching interfaces.
  - `main.py`: FastAPI app with `/health` and `/v1/score`, `/v1/score/batch`.
  - `pyproject.toml`: fastapi, uvicorn, pydantic, pytest, httpx.

- [ ] **Step 4: Run tests to verify GREEN**
  Run: `cd apps/optimizer && python3 -m pytest -q`
  Expected: PASS.

- [ ] **Step 5: Add Dockerfile and compose entry**
  - `apps/optimizer/Dockerfile` (python slim, install deps, run uvicorn).
  - `docker-compose.yml`: add `optimizer` service on port `${OPTIMIZER_PORT:-8000}:8000`, no DB.

- [ ] **Step 6: Commit**
  `git add apps/optimizer docker-compose.yml && git commit -m "feat(optimizer): add FastAPI scoring service"`

### Task 2: NestJS optimizer integration and match endpoints

**Files:**
- Create: `apps/api/src/optimizer/optimizer.types.ts`
- Create: `apps/api/src/optimizer/optimizer.client.ts`
- Create: `apps/api/src/optimizer/optimizer.service.ts`
- Create: `apps/api/src/optimizer/optimizer.module.ts`
- Modify: `apps/api/src/app.module.ts`
- Modify: `apps/api/src/cargos/cargos.controller.ts`
- Modify: `apps/api/src/cargos/cargos.service.ts`
- Modify: `apps/api/src/ships/ships.controller.ts`
- Modify: `apps/api/src/ships/ships.service.ts`
- Test: `apps/api/src/optimizer/optimizer.e2e-spec.ts`

**Interfaces:**
- `OptimizerClient.scoreBatch(...)` calls `OPTIMIZER_URL` (env, default `http://localhost:8000`) `/v1/score/batch` with timeout (e.g. 3000ms); returns `ScoreResult[]`; throws on non-2xx.
- `OptimizerService.getCargoMatches(cargoId, opts?: { refresh?: boolean })` => `MatchRecommendation[]`:
  - loads cargo (404 if missing), loads OPEN ship candidates (cap 20), maps to optimizer inputs (ports include lat/lon).
  - when refresh or no stored scores: call optimizer; on success upsert `MatchScore` rows (`where: { cargoId_shipId }` unique). on optimizer error: swallow and fall back to stored/null scores.
  - returns ranked items: `{ ship: ShipSummary, score: ScoreView | null }` where `score` null means pending.
- `OptimizerService.getShipMatches(shipId, opts?)` symmetric for OPEN cargo candidates.
- `ScoreView = { utilizationPct, ballastNm, co2KgPerTonneMile, suggestedSpeedKnots, confidence, explanation, computedAt }`.
- Endpoints (public, same access pattern as listing detail): `GET /cargos/:id/matches?refresh=1`, `GET /ships/:id/matches?refresh=1`.

- [ ] **Step 1: Write failing e2e test** `apps/api/src/optimizer/optimizer.e2e-spec.ts`
  - seed cargo + two ships; mock optimizer client/service to return deterministic scores => GET `/cargos/:id/matches` returns ranked matches with score fields and explanation.
  - optimizer throws => endpoint returns 200 with items having `score: null` (pending fallback) and no crash.
  - missing listing => 404.

- [ ] **Step 2: Run RED**
  Run: `cd apps/api && PATH=/Users/user/.nvm/versions/node/v24.22.1/bin:$PATH DATABASE_URL=postgresql://shortcut:shortcut@localhost:5433/shortcut_test JWT_ACCESS_SECRET=test-access JWT_REFRESH_SECRET=test-refresh NODE_ENV=test npm run test:e2e -- src/optimizer/optimizer.e2e-spec.ts`

- [ ] **Step 3: Implement client/service/module/controllers**
  - Keep client small (axios/fetch with timeout). Upsert via `prisma.matchScore.upsert`.
  - Controller methods on cargos/ships controllers (public + optional auth not needed) calling `OptimizerService`.
  - Register module in AppModule.

- [ ] **Step 4: Run GREEN + full API suites**
  Run focused e2e, then `npm run build --workspace apps/api`, unit, full e2e.

- [ ] **Step 5: Commit**
  `git add apps/api/src/optimizer apps/api/src/app.module.ts apps/api/src/cargos apps/api/src/ships && git commit -m "feat(api): add on-demand optimizer match endpoints"`

### Task 3: Web match recommendations UI

**Files:**
- Modify: `apps/web/src/types/api.ts`
- Modify: `apps/web/src/api/client.ts`
- Create: `apps/web/src/stores/matches.ts`
- Create: `apps/web/src/stores/matches.spec.ts`
- Create: `apps/web/src/components/MatchRecommendations.vue`
- Create: `apps/web/src/components/MatchRecommendations.spec.ts`
- Modify: `apps/web/src/views/CargoDetailView.vue`
- Modify: `apps/web/src/views/CargoDetailView.spec.ts`
- Modify: `apps/web/src/views/ShipDetailView.vue`
- Modify: `apps/web/src/views/ShipDetailView.spec.ts`

**Interfaces:**
- Types: `MatchScoreView { utilizationPct; ballastNm; co2KgPerTonneMile; suggestedSpeedKnots; confidence; explanation; computedAt }`, `CargoMatch { ship: Ship; score: MatchScoreView | null }`, `ShipMatch { cargo: Cargo; score: MatchScoreView | null }`.
- `cargosApi.matches(id, refresh?)` GET `/cargos/:id/matches` params `{ refresh?: '1' }`.
- `shipsApi.matches(id, refresh?)` similar.
- `useMatchStore` loads cargo/ship matches, exposes loading/error/items/refresh.
- `MatchRecommendations.vue` props: `kind: 'cargo'|'ship'`, `items`, `loading`, `error`, emits `refresh`.

- [ ] **Step 1: Write failing store/component tests**
  - store fetches and stores matches; refresh passes refresh=1.
  - component renders score cards, "Score pending" when score null, empty state, refresh button emits.

- [ ] **Step 2: Run RED**
  `cd /Users/user/Desktop/shortcut-v2/.worktrees/m4-optimizer && PATH=/Users/user/.nvm/versions/node/v24.22.1/bin:$PATH npm run test --workspace apps/web -- src/stores/matches.spec.ts src/components/MatchRecommendations.spec.ts`

- [ ] **Step 3: Implement types/api/store/component + detail view integration**
  - Add match section below details on both detail pages; load on mount; refresh button.

- [ ] **Step 4: Run GREEN + full web verification**
  focused tests, then full web test + build.

- [ ] **Step 5: Commit**
  `git add apps/web/src/types/api.ts apps/web/src/api/client.ts apps/web/src/stores/matches.ts apps/web/src/stores/matches.spec.ts apps/web/src/components/MatchRecommendations.vue apps/web/src/components/MatchRecommendations.spec.ts apps/web/src/views/CargoDetailView.vue apps/web/src/views/CargoDetailView.spec.ts apps/web/src/views/ShipDetailView.vue apps/web/src/views/ShipDetailView.spec.ts && git commit -m "feat(web): show optimizer match recommendations"`

### Task 4: Verification, CI/docs, closeout

**Files:**
- Modify: `.github/workflows/ci.yml` (add optimizer pytest job if not already)
- Modify: `README.md`
- Modify: `.superpowers/sdd/2026-12-20-m4-optimizer/progress.md`

- [ ] **Step 1: Run full verification**
  - Optimizer pytest: `cd apps/optimizer && python3 -m pytest -q`
  - API: build + unit + e2e (test DB env)
  - Web: test + build

- [ ] **Step 2: Add optimizer CI job**
  Add `optimizer` job in `.github/workflows/ci.yml` (python setup, install deps, pytest).

- [ ] **Step 3: Update README and SDD progress**
  Note M4 optimizer slice (on-demand, no worker) and local run command.

- [ ] **Step 4: Commit**
  `git add .github/workflows/ci.yml README.md && git commit -m "docs: note M4 optimizer slice"`

- [ ] **Step 5: Final whole-branch review + merge/push (per user direction)**
