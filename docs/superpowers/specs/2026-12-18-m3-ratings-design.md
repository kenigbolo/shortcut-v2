# M3 Ratings (Slice 1) — Design

**Date:** 2026-12-18
**Status:** Approved (user approved in chat)
**Scope:** M3 slice 1 — ratings only. Messaging + inbox is the next M3 slice.

## Intent

Add a trust signal after completed deals. Either deal participant can leave a one-time 1–5 rating (optional comment stored) for the other participant. Profiles show an aggregate score only.

## Decisions (settled)

- Rating is allowed only when `Deal.status == COMPLETED` and the rater is a deal participant (`buyerId` or `sellerId`).
- One rating per deal per rater: unique `(dealId, raterId)`. No edit, no delete.
- `ratee` is the other participant (derived server-side, never trusted from client).
- Score is an integer 1–5. Comment is optional, max 1000 chars, stored but **not** shown publicly in this slice.
- Public surface is aggregate only: `average` (1 decimal string/number as decided in plan) + `count`. No public review list.

## Data model

New Prisma model `Rating`:

- `id` cuid
- `dealId` FK -> `Deal` (cascade)
- `deal` relation
- `raterId` FK -> `User` (cascade)
- `rater` relation
- `rateeId` FK -> `User` (cascade)
- `ratee` relation
- `score` Int (1-5, validated in DTO/service)
- `comment` String? VarChar(1000)
- `createdAt` DateTime default now

Constraints/indexes:
- `@@unique([dealId, raterId])`
- `@@index([rateeId])`
- `@@index([dealId])`

## API

- `POST /deals/:id/ratings` (auth required)
  - Body: `{ score: number, comment?: string }`
  - 201 RatingView `{ id, dealId, raterId, rateeId, score, comment, createdAt }`
  - 400 invalid body / deal not completed / already rated (Prisma unique -> conflict or 400; pick one consistently)
  - 403/404 for non-participant (match existing deal access pattern: 404 to hide existence)
  - Emits no realtime event in this slice.

- Deal read responses (`GET /deals?participant=me`, `GET /deals/:id`) include:
  - `myRating: { id, score, comment, createdAt } | null`
  - `canRate: boolean` (completed && participant && myRating is null)

- Public profile (`GET /users/:id`) and own profile (`GET /users/me`) include:
  - `rating: { average: number | null, count: number }`
  - `average` is null when count is 0; otherwise rounded to one decimal.

## Web UI

- **My Listings → Deals tab** (existing): for a COMPLETED deal, show
  - `Rate counterparty` action when `canRate` is true (inline small form: score 1–5 + optional comment, submit/cancel)
  - `You rated: {score}/5` when `myRating` exists
  - nothing for non-completed deals
- **Public profile / own profile**: show aggregate rating block (`4.8 / 5 · 12 ratings` or `No ratings yet`). No individual comments.

## Error handling / security

- Server derives `rateeId` from deal participants; client never supplies it.
- Non-participants get 404 on deal rating attempts (consistent with existing deal access).
- Duplicate rating handled safely (unique constraint) -> 409 Conflict.
- Comment treated as plain text; rendered escaped by Vue.

## Testing

- API e2e: create completed deal fixture, rate success, duplicate 409, non-participant 404, not-completed 400, invalid score 400, aggregate appears on profile.
- Web unit: deals tab renders rate action / rated state; profile renders aggregate/no-ratings.
- Existing deal/profile suites remain green.

## Out of scope

- Public review/comment list, moderation, replies.
- Editing/deleting ratings.
- Messaging/inbox (M3 slice 2).
- Notifications.
