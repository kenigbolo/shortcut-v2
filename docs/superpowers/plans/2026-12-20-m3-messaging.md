# M3 Messaging + Inbox Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add 1:1 messaging (conversation per user pair) with inbox/unread/read and message-thread UI so deal/listing counterparties can coordinate in Shortcut.

**Architecture:** Extend the NestJS/Prisma API with `Conversation` + `Message` models and a `messages` module (controller/service/DTOs) enforcing participant-only access (404 hide). Extend the Vue web app with typed API/store and an Inbox + thread UI, plus “Message” entry points from public profile and deal cards. REST-only; no realtime transport.

**Tech Stack:** NestJS 11, Prisma 5/Postgres, class-validator DTOs, Jest + Supertest e2e (real test DB), Vue 3 + Pinia + Vitest + Vue Test Utils.

**Spec:** `docs/superpowers/specs/2026-12-20-m3-messaging-design.md`

## Global Constraints

- No Redis/BullMQ/worker/Socket.IO. REST-only (no `@nestjs/websockets`, no socket.io). `docs/deployment-decisions.md` unchanged.
- Auth: existing httpOnly JWT cookies + CSRF/global guards unchanged; all new endpoints require auth (default guard) and enforce participant/ownership checks.
- Privacy: non-participant access to a conversation/messages returns `404` (existence hidden). `ratee`/participant identity is server-derived where applicable.
- One conversation per user pair: unique canonicalized pair (`participantAId < participantBId`); get-or-create is idempotent (handle P2002 race).
- Message body: trimmed string, 1–2000 chars; empty/oversized => `400`. No message edit/delete in this slice.
- Public profile shows no private contact fields; no public comment/message list beyond participant inbox/thread.
- TDD for each behavior; do not claim green without running the command.

## Review Focus

- Non-participant reads/sends/read on a conversation must return 404 (not 403) — add e2e asserting 404 for an outsider on `GET/POST /conversations/:id/messages` and `POST /conversations/:id/read`.
- Duplicate conversation creation race (same pair concurrently) must resolve to one conversation (unique pair + P2002/get-or-create handling) — cover by service logic + e2e get-or-create idempotency.
- Mark-read must only mark messages from the *other* participant and must not leak/read other conversations — e2e asserts sender’s own messages remain unreadAt-null for sender view semantics and unreadCount becomes 0 only for the reader.
- Message body validation (empty/whitespace/2001 chars) returns 400; XSS is not executed (render as text) — e2e for 400; web renders message body as text node (no v-html).
- Web entry points must not allow messaging self and must handle 404/401 gracefully (no crash) — store/view tests cover self-guard and error path.

---

## File Structure

- Modify: `apps/api/prisma/schema.prisma` — add `Conversation`, `Message`, relations on `User`/`Deal`.
- Create: `apps/api/prisma/migrations/<timestamp>_m3_messaging/migration.sql` — migration for new tables/indexes/unique.
- Create: `apps/api/src/messages/dto/create-conversation.dto.ts` — `{ userId: string; dealId?: string }`.
- Create: `apps/api/src/messages/dto/create-message.dto.ts` — `{ body: string }` (trim + length).
- Create: `apps/api/src/messages/messages.service.ts` — get-or-create/list inbox/list messages/send/mark-read + view mapping.
- Create: `apps/api/src/messages/messages.controller.ts` — REST endpoints under `/conversations`.
- Create: `apps/api/src/messages/messages.module.ts` — wires Prisma + controller/service.
- Modify: `apps/api/src/app.module.ts` — import `MessagesModule`.
- Create: `apps/api/src/messages/messages.e2e-spec.ts` — API e2e.
- Modify: `apps/web/src/types/api.ts` — conversation/message types.
- Modify: `apps/web/src/api/client.ts` — `conversationsApi`.
- Create: `apps/web/src/stores/messages.ts` — inbox/thread state + actions.
- Create: `apps/web/src/stores/messages.spec.ts` — store tests.
- Create: `apps/web/src/views/InboxView.vue` — inbox list.
- Create: `apps/web/src/views/InboxView.spec.ts` — inbox view tests.
- Create: `apps/web/src/views/ConversationView.vue` — thread view.
- Create: `apps/web/src/views/ConversationView.spec.ts` — thread view tests.
- Modify: `apps/web/src/router/index.ts` — `/inbox`, `/inbox/:id` routes (auth required).
- Modify: `apps/web/src/components/AppHeader.vue` — Inbox nav link.
- Modify: `apps/web/src/views/PublicProfileView.vue` — “Message” action (authed, not self).
- Modify: `apps/web/src/views/PublicProfileView.spec.ts` — message action test.
- Modify: `apps/web/src/views/MyListingsView.vue` — “Message” action on deal cards for counterparty.
- Modify: `apps/web/src/views/MyListingsView.spec.ts` — deal message action test.
- Modify: `README.md` — note M3 messaging slice.

### Task 1: Conversation/Message model and API endpoints

**Files:**
- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/<timestamp>_m3_messaging/migration.sql`
- Create: `apps/api/src/messages/dto/create-conversation.dto.ts`
- Create: `apps/api/src/messages/dto/create-message.dto.ts`
- Create: `apps/api/src/messages/messages.service.ts`
- Create: `apps/api/src/messages/messages.controller.ts`
- Create: `apps/api/src/messages/messages.module.ts`
- Modify: `apps/api/src/app.module.ts`
- Test: `apps/api/src/messages/messages.e2e-spec.ts`

**Interfaces:**
- Consumes: `PrismaService` (`PrismaModule`), `@CurrentUser()` decorator, existing auth guard (global), existing `User`/`Deal` records.
- Produces: Prisma models
  - `Conversation { id, participantAId, participantBId, dealId?, lastMessageAt?, createdAt, updatedAt }` with `@@unique([participantAId, participantBId])`.
  - `Message { id, conversationId, senderId, body, createdAt, readAt? }`.
- Produces: API types (returned by service/controller)
  - `UserSummary = { id: string; username: string; role: Role }` (minimal; no private profile fields).
  - `MessageView = { id; conversationId; senderId; body; createdAt: string; readAt: string | null }`.
  - `ConversationView = { id; dealId: string | null; otherUser: UserSummary; lastMessage: { body; senderId; createdAt: string } | null; unreadCount: number; lastMessageAt: string | null; createdAt: string; updatedAt: string }`.
- Produces: endpoints
  - `POST /conversations` body `CreateConversationDto { userId: string; dealId?: string }` => `ConversationView` (get-or-create).
  - `GET /conversations` => `ConversationView[]` (inbox, desc by `lastMessageAt ?? updatedAt`).
  - `GET /conversations/:id/messages` => `MessageView[]` (asc by `createdAt`).
  - `POST /conversations/:id/messages` body `CreateMessageDto { body: string }` => `MessageView`.
  - `POST /conversations/:id/read` => `{ ok: true; unreadCount: 0 }`.

- [ ] **Step 1: Write the failing e2e test**

Create `apps/api/src/messages/messages.e2e-spec.ts` covering:
- registers users A (cargo owner) and B (ship owner) + outsider C; logs in as each.
- `POST /conversations { userId: B.id }` as A => 201 (or 200) with `id`, `otherUser.id === B.id`, `unreadCount === 0`, `lastMessage === null`; repeat same request => returns same conversation `id` (idempotent get-or-create).
- `POST /conversations { userId: A.id }` as A (self) => 400.
- `POST /conversations { userId: "missing" }` => 404.
- `POST /conversations/:id/messages { body: "  hello  " }` as A => 201 message with trimmed `body === "hello"`, `readAt === null`.
- invalid bodies => 400: `{ body: "" }`, `{ body: "   " }`, `{ body: "x".repeat(2001) }`.
- outsider C `GET /conversations/:id/messages` => 404; `POST /conversations/:id/messages` => 404; `POST /conversations/:id/read` => 404.
- B `GET /conversations` shows conversation with `unreadCount === 1`, `lastMessage.body === "hello"`.
- B `GET /conversations/:id/messages` => 1 message.
- B `POST /conversations/:id/read` => `{ ok: true, unreadCount: 0 }`; then B inbox `unreadCount === 0`.
- B sends reply; A inbox unreadCount becomes 1; A marks read.

Use the same e2e bootstrap/style as `apps/api/src/deals/ratings.e2e-spec.ts` (create Nest app, override guard/cookie handling as existing specs do). Assert status codes and key fields only.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/api && PATH=/Users/user/.nvm/versions/node/v24.22.1/bin:$PATH DATABASE_URL=postgresql://shortcut:shortcut@localhost:5433/shortcut_test JWT_ACCESS_SECRET=test-access JWT_REFRESH_SECRET=test-refresh NODE_ENV=test npm run test:e2e -- --runTestsByPath src/messages/messages.e2e-spec.ts`
Expected: FAIL (module/route missing).

- [ ] **Step 3: Add Prisma models and migration**

In `apps/api/prisma/schema.prisma` add:
```prisma
model Conversation {
  id             String    @id @default(cuid())
  participantAId String
  participantA   User      @relation("ConversationParticipantA", fields: [participantAId], references: [id], onDelete: Cascade)
  participantBId String
  participantB   User      @relation("ConversationParticipantB", fields: [participantBId], references: [id], onDelete: Cascade)
  dealId         String?
  deal           Deal?     @relation(fields: [dealId], references: [id], onDelete: SetNull)
  lastMessageAt  DateTime?
  createdAt      DateTime  @default(now())
  updatedAt      DateTime  @updatedAt
  messages       Message[]

  @@unique([participantAId, participantBId])
  @@index([participantAId, lastMessageAt])
  @@index([participantBId, lastMessageAt])
  @@index([dealId])
}

model Message {
  id             String       @id @default(cuid())
  conversationId String
  conversation   Conversation @relation(fields: [conversationId], references: [id], onDelete: Cascade)
  senderId       String
  sender         User         @relation("MessagesSent", fields: [senderId], references: [id], onDelete: Cascade)
  body           String       @db.VarChar(2000)
  readAt         DateTime?
  createdAt      DateTime     @default(now())

  @@index([conversationId, createdAt])
  @@index([senderId])
}
```
Add opposite relations on `User` (`conversationsA Conversation[] @relation("ConversationParticipantA")`, `conversationsB ...`, `messagesSent Message[] @relation("MessagesSent")`) and on `Deal` (`conversations Conversation[]`).

Create SQL migration at `apps/api/prisma/migrations/20261220120000_m3_messaging/migration.sql` creating tables/indexes/FKs/unique matching the schema (follow existing migration style). Run `cd apps/api && npx prisma generate` after schema change; ensure test DB has migration applied (`npx prisma migrate deploy` against test DB) before e2e.

- [ ] **Step 4: Implement DTOs, service, controller, module**

`create-conversation.dto.ts`:
```ts
export class CreateConversationDto {
  @IsString()
  @IsNotEmpty()
  userId!: string;

  @IsOptional()
  @IsString()
  dealId?: string;
}
```

`create-message.dto.ts`:
```ts
export class CreateMessageDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  body!: string;
}
```

`messages.service.ts` (key signatures; implement minimally to satisfy tests):
```ts
export type UserSummary = { id: string; username: string; role: Role };
export type MessageView = { id: string; conversationId: string; senderId: string; body: string; createdAt: string; readAt: string | null };
export type ConversationView = { id: string; dealId: string | null; otherUser: UserSummary; lastMessage: { body: string; senderId: string; createdAt: string } | null; unreadCount: number; lastMessageAt: string | null; createdAt: string; updatedAt: string };

@Injectable()
export class MessagesService {
  constructor(private readonly prisma: PrismaService) {}

  async getOrCreate(userId: string, dto: { userId: string; dealId?: string }): Promise<ConversationView> { /* canonicalize pair, reject self 400, ensure target exists 404, optional deal exists check (404 if missing), find-or-create by unique pair (handle P2002), return view */ }
  async listForUser(userId: string): Promise<ConversationView[]> { /* conversations where user is A or B, include other user + last message + unread count, order by lastMessageAt desc nulls last / updatedAt desc */ }
  async listMessages(conversationId: string, userId: string): Promise<MessageView[]> { /* assert participant 404, return messages asc */ }
  async send(conversationId: string, userId: string, body: string): Promise<MessageView> { /* assert participant 404, create message, update conversation.lastMessageAt/updatedAt, return view */ }
  async markRead(conversationId: string, userId: string): Promise<{ ok: true; unreadCount: 0 }> { /* assert participant 404, updateMany messages where conversationId, senderId != userId, readAt is null => set readAt now; return ok */ }
}
```

Implementation notes:
- Canonical pair: `[a,b] = [userId, dto.userId].sort(); participantAId=a; participantBId=b`.
- Self check before DB create.
- `getOrCreate`: on unique conflict, fetch existing and return it.
- Non-participant => `NotFoundException('Conversation not found')`.
- `unreadCount` = count of messages in convo where `senderId !== viewerId` and `readAt === null`.

`messages.controller.ts`:
```ts
@Controller('conversations')
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Post()
  create(@CurrentUser() user: { id: string }, @Body() dto: CreateConversationDto): Promise<ConversationView> { return this.messages.getOrCreate(user.id, dto); }

  @Get()
  list(@CurrentUser() user: { id: string }): Promise<ConversationView[]> { return this.messages.listForUser(user.id); }

  @Get(':id/messages')
  listMessages(@Param('id') id: string, @CurrentUser() user: { id: string }): Promise<MessageView[]> { return this.messages.listMessages(id, user.id); }

  @Post(':id/messages')
  send(@Param('id') id: string, @CurrentUser() user: { id: string }, @Body() dto: CreateMessageDto): Promise<MessageView> { return this.messages.send(id, user.id, dto.body); }

  @Post(':id/read')
  markRead(@Param('id') id: string, @CurrentUser() user: { id: string }): Promise<{ ok: true; unreadCount: 0 }> { return this.messages.markRead(id, user.id); }
}
```

`messages.module.ts` provides controller + service and imports `PrismaModule` if needed by project convention (follow existing modules). Register `MessagesModule` in `app.module.ts`.

- [ ] **Step 5: Run focused e2e to verify it passes**

Run the same command as Step 2.
Expected: PASS.

- [ ] **Step 6: Run full API verification**

Run:
`cd apps/api && PATH=/Users/user/.nvm/versions/node/v24.22.1/bin:$PATH npm run build`
`cd apps/api && PATH=/Users/user/.nvm/versions/node/v24.22.1/bin:$PATH DATABASE_URL=postgresql://shortcut:shortcut@localhost:5433/shortcut_test JWT_ACCESS_SECRET=test-access JWT_REFRESH_SECRET=test-refresh NODE_ENV=test npm run test -- --runInBand`
`cd apps/api && PATH=/Users/user/.nvm/versions/node/v24.22.1/bin:$PATH DATABASE_URL=postgresql://shortcut:shortcut@localhost:5433/shortcut_test JWT_ACCESS_SECRET=test-access JWT_REFRESH_SECRET=test-refresh NODE_ENV=test npm run test:e2e -- --runInBand`
Expected: build exits 0; unit/e2e all PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations/20261220120000_m3_messaging apps/api/src/messages apps/api/src/app.module.ts
git commit -m "feat(api): add conversations and messages endpoints"
```

### Task 2: Web inbox, thread, and message entry points

**Files:**
- Modify: `apps/web/src/types/api.ts`
- Modify: `apps/web/src/api/client.ts`
- Create: `apps/web/src/stores/messages.ts`
- Create: `apps/web/src/stores/messages.spec.ts`
- Create: `apps/web/src/views/InboxView.vue`
- Create: `apps/web/src/views/InboxView.spec.ts`
- Create: `apps/web/src/views/ConversationView.vue`
- Create: `apps/web/src/views/ConversationView.spec.ts`
- Modify: `apps/web/src/router/index.ts`
- Modify: `apps/web/src/components/AppHeader.vue`
- Modify: `apps/web/src/views/PublicProfileView.vue`
- Modify: `apps/web/src/views/PublicProfileView.spec.ts`
- Modify: `apps/web/src/views/MyListingsView.vue`
- Modify: `apps/web/src/views/MyListingsView.spec.ts`

**Interfaces:**
- Consumes: Task 1 endpoints and shapes.
- Produces web types in `apps/web/src/types/api.ts`:
  - `UserSummary { id: string; username: string; role: Role }`
  - `MessageView { id; conversationId; senderId; body; createdAt; readAt: string | null }`
  - `ConversationView { id; dealId: string | null; otherUser: UserSummary; lastMessage: { body; senderId; createdAt: string } | null; unreadCount: number; lastMessageAt: string | null; createdAt: string; updatedAt: string }`
  - `CreateConversationPayload { userId: string; dealId?: string }`
  - `CreateMessagePayload { body: string }`
- Produces API client `conversationsApi` in `apps/web/src/api/client.ts`:
  - `list(): Promise<AxiosResponse<ConversationView[]>>` GET `/conversations`
  - `create(payload: CreateConversationPayload)` POST `/conversations`
  - `messages(id: string)` GET `/conversations/:id/messages`
  - `send(id: string, payload: CreateMessagePayload)` POST `/conversations/:id/messages`
  - `markRead(id: string)` POST `/conversations/:id/read`
- Produces `useMessagesStore` (`apps/web/src/stores/messages.ts`): state `items`, `current`, `messages`, `loading`, `error`; actions `fetchInbox()`, `open(id)`, `startOrOpen(payload)`, `sendMessage(id, body)`, `markRead(id)`; getters/computed `totalUnread`.

- [ ] **Step 1: Write failing store tests**

Create `apps/web/src/stores/messages.spec.ts` (Vitest, mock `@/api/client` like other store specs): 
- `fetchInbox` stores conversations and exposes `totalUnread`.
- `sendMessage` appends returned message and updates conversation lastMessage.
- `markRead` clears unreadCount for current conversation.
- `startOrOpen` returns conversation id from API.

- [ ] **Step 2: Run store test to verify it fails**

Run: `cd /Users/user/Desktop/shortcut-v2/.worktrees/m3-messaging && PATH=/Users/user/.nvm/versions/node/v24.22.1/bin:$PATH npm run test --workspace apps/web -- src/stores/messages.spec.ts`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement types, API client, store**

Add types to `api.ts`; add `conversationsApi` to `client.ts` (import new types). Implement `useMessagesStore` with the actions above; `open(id)` fetches messages and marks read (swallow mark-read error but keep messages). Keep state minimal and typed.

- [ ] **Step 4: Run store test to verify it passes**

Run same command as Step 2.
Expected: PASS.

- [ ] **Step 5: Write failing view tests**

- `InboxView.spec.ts`: renders empty state; renders a conversation row (other username, preview, unread badge) and links to `/inbox/:id`.
- `ConversationView.spec.ts`: renders messages and sends a message via store action; shows other user name.
- Extend `PublicProfileView.spec.ts`: when authed and viewing another user, shows a “Message” button that creates/opens conversation (mock router push / store). When viewing self, no button.
- Extend `MyListingsView.spec.ts`: deal card shows “Message” action for counterparty (navigates to inbox conversation).

Follow existing view spec patterns (mount with router/pinia, stub API/store).

- [ ] **Step 6: Run focused view tests to verify RED**

Run: `cd /Users/user/Desktop/shortcut-v2/.worktrees/m3-messaging && PATH=/Users/user/.nvm/versions/node/v24.22.1/bin:$PATH npm run test --workspace apps/web -- src/views/InboxView.spec.ts src/views/ConversationView.spec.ts src/views/PublicProfileView.spec.ts src/views/MyListingsView.spec.ts`
Expected: FAIL for new assertions.

- [ ] **Step 7: Implement views, router, nav, and entry points**

- `InboxView.vue`: on mount `fetchInbox()`; list conversations with other user name/role, last message preview, unread badge when >0, time; link to `conversation` route; empty state.
- `ConversationView.vue`: on mount `open(id)`; render thread (sender-aligned bubbles/rows, body as text, timestamp); textarea + send button (disabled when empty/trimmed or sending, maxLength 2000); manual Refresh button calls `open(id)`; show errors via existing Toast pattern.
- `router/index.ts`: add auth-protected routes `{ path: '/inbox', name: 'inbox', component: () => import('@/views/InboxView.vue'), meta: { requiresAuth: true } }` and `{ path: '/inbox/:id', name: 'conversation', component: () => import('@/views/ConversationView.vue'), meta: { requiresAuth: true } }`.
- `AppHeader.vue`: add Inbox nav link (when authenticated) after My listings/Profile; optional small unread count badge is nice-to-have (only if cheap via store) — do not add polling.
- `PublicProfileView.vue`: add a “Message” BaseButton visible when `auth.isAuthenticated && !isSelf`; on click call `messagesStore.startOrOpen({ userId: userId.value })` then `router.push({ name: 'conversation', params: { id } })`; disable while pending; surface error with existing `error` toast.
- `MyListingsView.vue`: for each deal, compute counterparty id (`deal.buyerId === currentUserId ? deal.sellerId : deal.buyerId`); show “Message” BaseButton (not for self edge case) that starts/opens conversation with `{ userId: counterpartyId, dealId: deal.id }` and routes to conversation.

Keep styling consistent with existing Tailwind classes/components (`BaseButton`, `BaseCard`, `EmptyState`, `Toast`). No `v-html`.

- [ ] **Step 8: Run focused web tests to verify GREEN**

Run same command as Step 6.
Expected: PASS.

- [ ] **Step 9: Run full web verification**

Run:
`cd /Users/user/Desktop/shortcut-v2/.worktrees/m3-messaging && PATH=/Users/user/.nvm/versions/node/v24.22.1/bin:$PATH npm run test --workspace apps/web`
`cd /Users/user/Desktop/shortcut-v2/.worktrees/m3-messaging && PATH=/Users/user/.nvm/versions/node/v24.22.1/bin:$PATH npm run build --workspace apps/web`
Expected: all PASS; build exits 0.

- [ ] **Step 10: Commit**

```bash
git add apps/web/src/types/api.ts apps/web/src/api/client.ts apps/web/src/stores/messages.ts apps/web/src/stores/messages.spec.ts apps/web/src/views/InboxView.vue apps/web/src/views/InboxView.spec.ts apps/web/src/views/ConversationView.vue apps/web/src/views/ConversationView.spec.ts apps/web/src/router/index.ts apps/web/src/components/AppHeader.vue apps/web/src/views/PublicProfileView.vue apps/web/src/views/PublicProfileView.spec.ts apps/web/src/views/MyListingsView.vue apps/web/src/views/MyListingsView.spec.ts
git commit -m "feat(web): add inbox and conversation messaging"
```

### Task 3: Verification, docs, and SDD closeout

**Files:**
- Modify: `README.md`
- Modify: `.superpowers/sdd/2026-12-20-m3-messaging/progress.md`

- [ ] **Step 1: Run full verification (API + web)**

Run:
`cd /Users/user/Desktop/shortcut-v2/.worktrees/m3-messaging && PATH=/Users/user/.nvm/versions/node/v24.22.1/bin:$PATH DATABASE_URL=postgresql://shortcut:shortcut@localhost:5433/shortcut_test JWT_ACCESS_SECRET=test-access JWT_REFRESH_SECRET=test-refresh NODE_ENV=test npm run test --workspace apps/api -- --runInBand`
`cd /Users/user/Desktop/shortcut-v2/.worktrees/m3-messaging && PATH=/Users/user/.nvm/versions/node/v24.22.1/bin:$PATH DATABASE_URL=postgresql://shortcut:shortcut@localhost:5433/shortcut_test JWT_ACCESS_SECRET=test-access JWT_REFRESH_SECRET=test-refresh NODE_ENV=test npm run test:e2e --workspace apps/api -- --runInBand`
`cd /Users/user/Desktop/shortcut-v2/.worktrees/m3-messaging && PATH=/Users/user/.nvm/versions/node/v24.22.1/bin:$PATH npm run test --workspace apps/web`
`cd /Users/user/Desktop/shortcut-v2/.worktrees/m3-messaging && PATH=/Users/user/.nvm/versions/node/v24.22.1/bin:$PATH npm run build --workspace apps/web`
Expected: all PASS.

- [ ] **Step 2: Update README**

In `README.md`, update the milestone note to mention M3 messaging+inbox (1:1 conversations, inbox/unread, message from profile/deal), REST-only/no Socket.IO.

- [ ] **Step 3: Mark SDD progress complete**

Append to `.superpowers/sdd/2026-12-20-m3-messaging/progress.md`: tasks 1-3 done, verification results, final review outcome.

- [ ] **Step 4: Commit**

```bash
git add README.md
git commit -m "docs: note M3 messaging inbox slice"
```

- [ ] **Step 5: Final whole-branch review + merge/push**

Run final whole-branch review against `main` base, then (per user direction) ff-merge to `main` and push `main` + branch. Do not commit `.superpowers/` artifacts if gitignored.
