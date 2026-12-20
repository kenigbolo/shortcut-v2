# M4 Optimizer (Slice 1) — Design

**Date:** 2026-12-20
**Status:** Proposed (pending approval)
**Branch:** `m4-optimizer`
**Depends on:** M3 messaging/inbox on `main` (`52c60a8`)

## Intent

Turn listings into decision support by scoring cargo↔ship fit with an explainable utilization/emissions heuristic, so users can see *why* a match is good and which counterparties to contact first.

## Goals / Non-goals

**Goals**
- FastAPI optimizer service (`apps/optimizer`) with `POST /v1/score` and `POST /v1/score/batch` (stateless, no DB).
- Deterministic explainable heuristic: fill/utilization %, ballast distance proxy (port-to-port from lat/lon), CO₂ kg per tonne-mile estimate, suggested speed, confidence, plain-language `explanation`.
- NestJS optimizer module/client: on-demand scoring for a listing against opposite-side open candidates, persist results to existing `MatchScore` model, graceful fallback when optimizer unavailable (`score pending`, null scores).
- Web: show score card(s) and top recommendations on cargo/ship detail pages (utilization/CO₂/ballast/speed + explanation), with loading/pending/empty states.
- Golden pytest fixtures + NestJS/web tests.

**Non-goals (this slice)**
- No BullMQ/Redis worker, no async background re-scoring queue.
- No AIS/live tracking, no ML, no route optimization beyond port-to-port heuristic.
- No broker ranking/payment/settlement logic; no Socket.IO.

## Constraints

- No Redis/BullMQ/worker/Socket.IO. REST-only integration (NestJS -> optimizer HTTP).
- Optimizer stateless; NestJS owns persistence (`MatchScore`) and auth/ownership rules.
- Fallback required: listing/detail works when optimizer is down (scores null + "score pending").
- Keep existing auth/cookies/CORS behavior unchanged.

## Approaches

1. **On-demand REST scoring (chosen).** When a listing detail is loaded (or user clicks "Refresh scores"), NestJS fetches opposite-side OPEN candidates, calls optimizer `/v1/score/batch`, upserts `MatchScore`, and returns ranked results. Simple, no queue infra, matches current constraints.
2. **Async BullMQ re-scoring worker.** Better freshness at scale, but reintroduces Redis queue/worker and operational complexity; conflicts with current project constraint.
3. **Score only on listing create.** Minimal but stale/missing for existing counterparties and gives weak recommendations.

Chosen: **(1)**.

## Contract / data flow

- `POST /v1/score` request: `{ cargo: {...}, ship: {...} }` (includes port lat/lon, weights/volume/dates/type). Response: `{ utilization_pct, ballast_avoided_t, co2_kg_per_tonne_mile, suggested_speed_knots, confidence, explanation }`.
- `POST /v1/score/batch` request: `{ cargo, ships[] }` or `{ ship, cargos[] }` (one listing + N candidates). Response: ranked results per candidate with same score fields.
- NestJS maps Prisma models to optimizer DTOs (ports include lat/lon). Upserts `MatchScore` by `(cargoId, shipId)`.
- New API read surface (auth not required beyond existing public listing rules): `GET /cargos/:id/matches` and `GET /ships/:id/matches` (or equivalent) returns ranked candidates + stored score/pending state; optional `?refresh=1` triggers on-demand rescoring.

## Heuristic (v1, explainable)

- Utilization = `min(cargo.weight / ship.availableSpace, 1) * 100` (clamped; volume-aware only if both present).
- Ballast proxy = haversine distance(ship.presentPort -> cargo.presentPort) in nm; "avoided" when match selected vs empty reposition baseline (simple deterministic formula, documented).
- CO₂ estimate = distance * cargo.weight * emission_factor(speed) / tonne-mile normalization; suggested speed from simple band (e.g. 12/14/16 kn) minimizing emissions within window.
- Confidence reduced for missing volume/destination/price data. Explanation is a short human string.

## Web

- Cargo/Ship detail pages: "Match recommendations" section showing top matches (counterparty summary, route/date, score bars/gauge, explanation, "score pending" when null/unavailable).
- Manual "Refresh scores" action; no polling.
- Reuse existing Tailwind card/badge patterns; accessible labels.

## Testing

- Optimizer: pytest golden fixtures for score/batch determinism and explanation presence.
- API: e2e for matches endpoint, persistence/upsert, optimizer-down fallback (mocked client).
- Web: store/view tests for loading/success/pending/empty/error states.

## Risks / follow-ups

- Heuristic will be approximate; explanation must state basis.
- Batch size capped (e.g. 20 candidates) to keep on-demand latency predictable.
- Future M4.x: async re-scoring worker, richer constraints, broker-aware ranking.
