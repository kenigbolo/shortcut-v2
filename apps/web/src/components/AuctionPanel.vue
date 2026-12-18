<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import BaseButton from '@/components/BaseButton.vue'
import BaseCard from '@/components/BaseCard.vue'
import Toast from '@/components/Toast.vue'
import { useAuctionStore } from '@/stores/auction'
import { useAuthStore } from '@/stores/auth'
import { useBidStore } from '@/stores/bid'
import type { AccountRole, BidMineItem, BidView, ListingKind } from '@/types/api'

const props = withDefaults(
  defineProps<{
    /** Listing this auction sits on. */
    listingId: string
    kind: ListingKind
    /** Listing owner; only the owner sees every amount. */
    ownerId: string
    /** Auction id when known; falls back to `listingId`. */
    auctionId?: string | null
  }>(),
  { auctionId: null },
)

const auctionStore = useAuctionStore()
const bidStore = useBidStore()
const auth = useAuthStore()

/** Id used for `GET /auctions/:id`, SSE and refetch. */
const targetId = computed(() => props.auctionId ?? '')

const auction = computed(() => auctionStore.current)

const userId = computed(() => auth.user?.id ?? null)
const isOwner = computed(() => userId.value !== null && userId.value === props.ownerId)

/** Opposite side may bid; never the owner, never brokers, never admins. */
const oppositeRole = computed<AccountRole>(() => (props.kind === 'cargo' ? 'SHIP_OWNER' : 'CARGO_OWNER'))

const isOpen = computed(() => auction.value?.status === 'OPEN')
const isClosed = computed(() => auction.value?.status === 'CLOSED')
const isCancelled = computed(() => auction.value?.status === 'CANCELLED')

const canBid = computed(
  () =>
    Boolean(auth.user) &&
    !isOwner.value &&
    auth.user?.role === oppositeRole.value &&
    isOpen.value &&
    remainingMs.value > 0,
)

/** The caller's own active bid, from the summary or `mine`. */
const ownBid = computed<BidView | null>(() => {
  const current = auction.value
  const id = userId.value
  if (!current || !id) return null

  const candidates: BidView[] = []
  if (current.ownBid) candidates.push(current.ownBid)
  for (const item of bidStore.mine) {
    const mine = item as BidMineItem
    if (mine.auctionId === current.id && mine.bidderId === id) candidates.push(item)
  }
  // Avoid duplicates between `ownBid` and `mine`.
  const unique = new Map<string, BidView>()
  for (const candidate of candidates) unique.set(candidate.id, candidate)

  for (const candidate of unique.values()) {
    if (candidate.bidderId === id && candidate.status === 'ACTIVE') return candidate
  }
  return null
})

/** Every amount is only ever rendered for the listing owner. */
const ownerBids = computed<BidView[]>(() => {
  if (!isOwner.value) return []
  return auction.value?.bids ?? []
})

const bidCount = computed(() => auction.value?.bidCount ?? 0)

/** Winner price renders only after close. */
const winner = computed(() => (isClosed.value ? (auction.value?.winner ?? null) : null))

const statusLabel = computed(() => {
  if (isClosed.value) return 'Closed'
  if (isCancelled.value) return 'Cancelled'
  return 'Open'
})

/* ------------------------------- countdown ------------------------------ */

const now = ref(Date.now())
let tickTimer: ReturnType<typeof setInterval> | null = null

const remainingMs = computed(() => {
  const endsAt = auction.value?.endsAt
  if (!endsAt) return 0
  const end = Date.parse(endsAt)
  if (Number.isNaN(end)) return 0
  return end - now.value
})

function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const pad = (value: number): string => String(value).padStart(2, '0')
  if (hours > 0) return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
  return `${pad(minutes)}:${pad(seconds)}`
}

const countdown = computed(() => formatCountdown(remainingMs.value))

/* --------------------------------- bids --------------------------------- */

const bidPrice = ref('')
const bidNote = ref('')

/** Read the raw string; Vue would otherwise cast `type="number"` to a number. */
function onBidPriceInput(event: Event): void {
  bidPrice.value = (event.target as HTMLInputElement).value
}
const submitting = ref(false)

const editing = ref(false)
const editPrice = ref('')
const editNote = ref('')

/** Read the raw string; Vue would otherwise cast `type="number"` to a number. */
function onEditPriceInput(event: Event): void {
  editPrice.value = (event.target as HTMLInputElement).value
}
const editSubmitting = ref(false)

const canManageOwnBid = computed(() => ownBid.value !== null && canBid.value)

async function refresh(): Promise<void> {
  if (!targetId.value) return
  await auctionStore.fetch(targetId.value)
  await bidStore.fetchMine()
}

async function placeBid(): Promise<void> {
  if (!auction.value || !canBid.value) return
  const price = bidPrice.value.trim()
  if (!price) return
  submitting.value = true
  try {
    const note = bidNote.value.trim()
    const result = await bidStore.place(auction.value.id ?? targetId.value, {
      price,
      note,
    })
    if (result) {
      bidPrice.value = ''
      bidNote.value = ''
      await refresh()
    }
  } finally {
    submitting.value = false
  }
}

function startEdit(): void {
  if (!ownBid.value) return
  editing.value = true
  editPrice.value = ownBid.value.price
  editNote.value = ownBid.value.note ?? ''
}

function cancelEdit(): void {
  editing.value = false
  editPrice.value = ''
  editNote.value = ''
}

async function saveEdit(): Promise<void> {
  if (!ownBid.value) return
  const price = editPrice.value.trim()
  if (!price) return
  editSubmitting.value = true
  try {
    const note = editNote.value.trim()
    const result = await bidStore.update(ownBid.value.id, { price, note })
    if (result) {
      editing.value = false
      await refresh()
    }
  } finally {
    editSubmitting.value = false
  }
}

async function withdrawOwnBid(): Promise<void> {
  if (!ownBid.value) return
  const result = await bidStore.withdraw(ownBid.value.id)
  if (result) await refresh()
}

/* ------------------------------ lifecycle ------------------------------- */

function onVisibilityChange(): void {
  if (document.visibilityState === 'visible' && targetId.value) {
    void auctionStore.fetch(targetId.value)
  }
}

onMounted(() => {
  auctionStore.clearCurrent()
  if (targetId.value) {
    void auctionStore.fetch(targetId.value)
    try {
      auctionStore.subscribe(targetId.value)
    } catch {
      // SSE is best-effort; REST keeps the panel correct.
    }
  }
  void bidStore.fetchMine()
  document.addEventListener('visibilitychange', onVisibilityChange)
  tickTimer = setInterval(() => {
    now.value = Date.now()
  }, 1000)
})

onUnmounted(() => {
  auctionStore.unsubscribe()
  auctionStore.clearCurrent()
  document.removeEventListener('visibilitychange', onVisibilityChange)
  if (tickTimer !== null) {
    clearInterval(tickTimer)
    tickTimer = null
  }
})
</script>

<template>
  <BaseCard padding="lg" class="auction-panel" data-testid="auction-panel">
    <div class="flex items-start justify-between gap-3">
      <h2 class="text-sm font-bold uppercase tracking-[0.12em] text-muted">Auction</h2>
      <span
        class="inline-flex items-center rounded-full border border-hairline bg-surface-soft px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted"
        :class="isOpen ? 'border-brand/30 text-brand-strong dark:text-brand' : ''"
      >
        {{ statusLabel }}
      </span>
    </div>

    <template v-if="auction">
      <div class="mt-4 grid gap-3 sm:grid-cols-2">
        <div class="rounded-xl border border-hairline bg-surface-soft px-4 py-3">
          <p class="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
            {{ isOpen ? 'Time remaining' : 'Ends at' }}
          </p>
          <p
            data-testid="auction-countdown"
            aria-live="off"
            class="mt-1 font-mono text-xl font-bold tabular-nums text-body"
          >
            {{ isOpen ? countdown : '00:00' }}
          </p>
        </div>
        <div class="rounded-xl border border-hairline bg-surface-soft px-4 py-3">
          <p class="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Bids</p>
          <p data-testid="bid-count" class="mt-1 text-xl font-bold text-body">{{ bidCount }}</p>
        </div>
      </div>

      <p v-if="isOpen" class="mt-2 text-xs text-muted">
        Bid amounts stay private until the auction closes. {{ bidCount }} sealed
        {{ bidCount === 1 ? 'bid' : 'bids' }} so far.
      </p>

      <!-- Activity (no amounts unless you are allowed to see them) -->
      <ul
        data-testid="auction-activity"
        aria-live="polite"
        class="mt-4 space-y-1.5 text-sm text-muted"
      >
        <li>{{ bidCount }} {{ bidCount === 1 ? 'bid' : 'bids' }} placed.</li>
        <li v-if="isClosed">Auction closed.</li>
        <li v-if="isCancelled">Auction cancelled.</li>
      </ul>

      <!-- Winner, only after close -->
      <div
        v-if="winner"
        class="mt-4 rounded-xl border border-brand/30 bg-brand-soft px-4 py-3 dark:bg-surface-soft"
      >
        <p class="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Winner</p>
        <p class="mt-1 text-sm font-semibold text-body">
          @{{ winner.username }} ·
          <span class="font-mono tabular-nums">{{ winner.price }}</span> USD
        </p>
      </div>

      <!-- Every amount, owner only -->
      <section v-if="isOwner && ownerBids.length" class="mt-4" aria-label="All bids">
        <h3 class="text-xs font-bold uppercase tracking-[0.12em] text-muted">All bids</h3>
        <ul class="mt-2 space-y-1.5">
          <li
            v-for="b in ownerBids"
            :key="b.id"
            class="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-surface-soft px-4 py-2.5 text-sm"
          >
            <span class="text-muted">
              {{ b.bidderId }}
              <span class="ml-1 text-[11px] uppercase tracking-[0.08em]">{{ b.status }}</span>
            </span>
            <span class="font-mono font-semibold tabular-nums text-body">{{ b.price }} USD</span>
          </li>
        </ul>
      </section>

      <!-- Caller's own bid -->
      <section v-if="ownBid" class="mt-4 rounded-xl border border-hairline bg-surface-soft px-4 py-3" aria-label="Your bid">
        <p class="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Your bid</p>
        <p class="mt-1 text-sm font-semibold text-body">
          <span class="font-mono tabular-nums">{{ ownBid.price }}</span> USD
          <span v-if="ownBid.note" class="ml-1 font-normal text-muted">· {{ ownBid.note }}</span>
        </p>
        <div v-if="canManageOwnBid && !editing" class="mt-3 flex flex-wrap gap-2">
          <BaseButton variant="secondary" size="sm" @click="startEdit">Edit</BaseButton>
          <BaseButton variant="danger" size="sm" :loading="bidStore.loading" @click="withdrawOwnBid">
            Withdraw
          </BaseButton>
        </div>

        <form
          v-if="canManageOwnBid && editing"
          class="mt-3 space-y-3"
          aria-label="Edit your bid"
          @submit.prevent="saveEdit"
        >
          <div class="grid gap-3 sm:grid-cols-2">
            <label class="block">
              <span class="mb-1 block text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
                Bid amount (USD)
              </span>
              <input
                :value="editPrice"
                type="number"
                inputmode="decimal"
                min="0.01"
                step="0.01"
                required
                aria-label="Edit your bid (USD)"
                class="min-h-11 w-full rounded-xl border border-hairline bg-surface px-3 text-sm text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                @input="onEditPriceInput"
              />
            </label>
            <label class="block">
              <span class="mb-1 block text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
                Note (optional)
              </span>
              <input
                v-model="editNote"
                type="text"
                aria-label="Edit note"
                class="min-h-11 w-full rounded-xl border border-hairline bg-surface px-3 text-sm text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              />
            </label>
          </div>
          <div class="flex flex-wrap gap-2">
            <BaseButton type="submit" size="sm" :loading="editSubmitting">Save bid</BaseButton>
            <BaseButton variant="ghost" size="sm" @click="cancelEdit">Cancel</BaseButton>
          </div>
        </form>
      </section>

      <!-- Bid form: opposite side only, never owner, while open -->
      <form
        v-if="canBid"
        class="mt-4 space-y-3 rounded-xl border border-hairline bg-surface-soft p-4"
        aria-label="Place a bid"
        @submit.prevent="placeBid"
      >
        <p class="text-sm font-semibold text-body">
          {{ ownBid ? 'Update your bid' : 'Place a sealed bid' }}
        </p>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="block">
            <span class="mb-1 block text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
              Your bid (USD)
            </span>
            <input
              :value="bidPrice"
              type="number"
              inputmode="decimal"
              min="0.01"
              step="0.01"
              required
              aria-label="Your bid (USD)"
              placeholder="0.00"
              class="min-h-11 w-full rounded-xl border border-hairline bg-surface px-3 text-sm text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              @input="onBidPriceInput"
            />
          </label>
          <label class="block">
            <span class="mb-1 block text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
              Note (optional)
            </span>
            <input
              v-model="bidNote"
              type="text"
              aria-label="Bid note (optional)"
              class="min-h-11 w-full rounded-xl border border-hairline bg-surface px-3 text-sm text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            />
          </label>
        </div>
        <BaseButton type="submit" :loading="submitting" block>
          {{ ownBid ? 'Update bid' : 'Place bid' }}
        </BaseButton>
      </form>

      <p v-if="!canBid && isOpen && !isOwner" class="mt-4 text-xs leading-relaxed text-muted">
        Only {{ oppositeRole === 'SHIP_OWNER' ? 'ship owners' : 'cargo owners' }} can bid on this
        listing. Amounts stay private until close.
      </p>
    </template>

    <p v-else-if="auctionStore.loading" class="mt-4 text-sm text-muted">Loading auction…</p>
    <p v-else class="mt-4 text-sm text-muted">No auction is running for this listing.</p>

    <Transition name="fade">
      <Toast v-if="auctionStore.error" class="mt-4" :message="auctionStore.error" tone="error" />
    </Transition>
    <Transition name="fade">
      <Toast v-if="bidStore.error" class="mt-4" :message="bidStore.error" tone="error" />
    </Transition>
  </BaseCard>
</template>
