# M3 Messaging + Inbox (Slice 2) — Design

**Date:** 2026-12-20
**Status:** Approved (short design)
**Branch:** `m3-messaging`
**Depends on:** M3 ratings slice 1 (`dd4ab07`)

## Intent

Let counterparties coordinate around a deal/listing without leaving Shortcut. Completes the roadmap M3 item ("messaging + ratings + inbox").

## Goals / Non-goals

**Goals**
- 1:1 inbox + conversation thread.
- Unread counts and mark-read.
- Initiate messaging from a public profile and from a deal (participants only).

**Non-goals**
- Real-time push (Socket.IO/WS), email notifications, attachments, group chat, broker-on-behalf, message editing/deletion, search.

## Constraints

- No Redis/BullMQ/worker/Socket.IO. REST-only, consistent with M2/M3 constraint.
- Auth via existing httpOnly JWT cookies + CSRF guards unchanged.
- Participant/private access: non-participant message access returns 404 (existence hidden).

## Approach (chosen)

**Pair-thread, REST-only (chosen).** A `Conversation` is a unique canonicalized pair of users, optionally linked to a deal/listing context; inbox is the pair thread. Smallest design that satisfies spec "thread + inbox + unread counts" within current infra constraints.

**Alternatives considered**
- *Per-deal/listing thread*: clearer context but duplicates threads across deals and complicates "message from profile".
- *Socket.IO real-time inbox*: matches spec event note, but conflicts with no-Redis/Socket.IO constraint and adds infra; deferred.

## Data model

- `Conversation`: `id`, `participantAId`, `participantBId` (canonicalized order, unique pair), optional `dealId` (nullable FK) / optional listing context ref (nullable), `lastMessageAt`, `createdAt`, `updatedAt`. Indexes for participant lookup and `lastMessageAt`.
- `Message`: `id`, `conversationId`, `senderId`, `body` (VarChar 2000, trimmed, non-empty), `createdAt`, `readAt` (nullable). Index on `(conversationId, createdAt)`.

Rules: one conversation per user pair (get-or-create). `body` 1–2000 chars. Only participants can read/send/mark-read.

## API (all authenticated)

- `GET /conversations` — inbox list: other participant summary, last message preview, `unreadCount`, `lastMessageAt`; ordered desc.
- `POST /conversations` — get-or-create by `{ userId, dealId? }`; 404 if target missing; 400 if self; returns conversation.
- `GET /conversations/:id/messages` — participant-only; messages ordered asc (paged/cursor or limit). Non-participant 404.
- `POST /conversations/:id/messages` — participant-only; body `{ body }`; creates message, updates `lastMessageAt`. Returns message.
- `POST /conversations/:id/read` — participant-only; marks unread messages from the other participant as read (`readAt=now`); returns `{ unreadCount: 0 }`/conversation summary.

## Web

- `/inbox` view: conversation list with other user, last message preview, unread badge/count, empty state.
- Conversation thread view/pane: messages ordered oldest→newest, send box (max 2000), refresh-on-open + manual refresh button (no WS/polling loop required beyond manual refresh; optional lightweight interval can be added later if needed).
- Entry points: “Message” action on `PublicProfileView`; “Message” action on deal cards for the counterparty (participants only).
- Nav: Inbox link with unread indicator (count fetched on load/refresh).

## Error/edge cases

- Self-message/create: 400.
- Missing user/conversation or non-participant: 404.
- Empty/oversized body: 400.
- Duplicate create race: unique pair constraint + get-or-create retry/handle P2002.

## Testing

- API e2e: create/get-or-create conversation, self/404 guards, participant-only 404, send message validation, inbox unread count, mark-read, deal-context initiation.
- Web unit: store send/refresh/read flows, InboxView renders list/unread/empty, thread send/mark-read, PublicProfile/Deal card message action.

## Out of scope

Real-time transport, notifications, attachments, group chat, moderation/reporting, message search/edit/delete, multi-party/broker threads.
