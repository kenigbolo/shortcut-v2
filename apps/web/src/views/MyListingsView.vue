<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import BaseButton from '@/components/BaseButton.vue'
import BaseCard from '@/components/BaseCard.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import Toast from '@/components/Toast.vue'
import { useAuthStore } from '@/stores/auth'
import { useBidStore } from '@/stores/bid'
import { useCargoStore } from '@/stores/cargo'
import { useDealStore } from '@/stores/deal'
import { useMessagesStore } from '@/stores/messages'
import { useShipStore } from '@/stores/ship'
import type { BidMineItem, BidView, Cargo, DealView, ListingKind, Ship } from '@/types/api'

type Tab = 'cargo' | 'ship' | 'bids' | 'deals'

const tabs: Tab[] = ['cargo', 'ship', 'bids', 'deals']

const cargoStore = useCargoStore()
const shipStore = useShipStore()
const bidStore = useBidStore()
const dealStore = useDealStore()
const auth = useAuthStore()
const messagesStore = useMessagesStore()
const router = useRouter()

const activeTab = ref<Tab>('cargo')
const actionError = ref<string | null>(null)
const cancellingId = ref<string | null>(null)
const actionPendingId = ref<string | null>(null)
const cargoTabRef = ref<HTMLButtonElement | null>(null)
const shipTabRef = ref<HTMLButtonElement | null>(null)
const bidsTabRef = ref<HTMLButtonElement | null>(null)
const dealsTabRef = ref<HTMLButtonElement | null>(null)

const ratingDealId = ref<string | null>(null)
const ratingScore = ref<number>(5)
const ratingComment = ref('')
const ratingSubmittingId = ref<string | null>(null)
const messagePendingId = ref<string | null>(null)

const cargoItems = computed(() => cargoStore.items)
const shipItems = computed(() => shipStore.items)
/** The caller's own bids; only own bids are ever listed (amounts are private until close). */
const bidItems = computed<BidView[]>(() => bidStore.mine)
/** The caller's deals as seller or buyer. */
const dealItems = computed<DealView[]>(() => dealStore.items)
/** Current user id, for owner-only actions; `null` when signed out. */
const currentUserId = computed<string | null>(() => auth.user?.id ?? null)

const loading = computed(() => {
  switch (activeTab.value) {
    case 'cargo':
      return cargoStore.loading
    case 'ship':
      return shipStore.loading
    case 'bids':
      return bidStore.loading
    case 'deals':
      return dealStore.loading
  }
})

const listError = computed(() => {
  switch (activeTab.value) {
    case 'cargo':
      return cargoStore.error
    case 'ship':
      return shipStore.error
    case 'bids':
      return bidStore.error
    case 'deals':
      return dealStore.error
  }
})

function tabRef(tab: Tab): HTMLButtonElement | null {
  switch (tab) {
    case 'cargo':
      return cargoTabRef.value
    case 'ship':
      return shipTabRef.value
    case 'bids':
      return bidsTabRef.value
    case 'deals':
      return dealsTabRef.value
  }
}

/** Ruling: `mine` is typed `BidView[]`; rows from `fetchMine()` are `BidMineItem`s, `place()` appends plain `BidView`s. */
function isBidMineItem(bid: BidView): bid is BidMineItem {
  return 'listing' in bid
}

function listingRoute(kind: ListingKind, id: string): string {
  return kind === 'cargo' ? `/cargos/${id}` : `/ships/${id}`
}

function formatType(value: string): string {
  const words = value.toLowerCase().split('_')
  return `${words[0]?.charAt(0).toUpperCase() ?? ''}${words[0]?.slice(1) ?? ''} ${words
    .slice(1)
    .join(' ')}`.trim()
}

function formatDate(value: string): string {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(parsed)
}

function cargoRoute(cargo: Cargo): string {
  return cargo.presentPort.name + ' → ' + cargo.destinationPort.name
}

function shipRoute(ship: Ship): string {
  return ship.presentPort.name + ' → ' + (ship.destinationPort?.name ?? 'Destination open')
}

async function loadCargo(): Promise<void> {
  await cargoStore.fetchList({ owner: 'me' })
}

async function loadShip(): Promise<void> {
  await shipStore.fetchList({ owner: 'me' })
}

async function loadBids(): Promise<void> {
  await bidStore.fetchMine()
}

async function loadDeals(): Promise<void> {
  await dealStore.fetchList()
}

function loadActive(): void {
  actionError.value = null
  if (activeTab.value === 'cargo') void loadCargo()
  else if (activeTab.value === 'ship') void loadShip()
  else if (activeTab.value === 'bids') void loadBids()
  else void loadDeals()
}

async function focusTab(tab: Tab): Promise<void> {
  await nextTick()
  tabRef(tab)?.focus()
}

function switchTab(tab: Tab): void {
  if (activeTab.value === tab) return
  activeTab.value = tab
}

async function onTabKeydown(event: KeyboardEvent, current: Tab): Promise<void> {
  const currentIndex = tabs.indexOf(current)
  let next: Tab | null = null

  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
    next = tabs[(currentIndex + 1) % tabs.length] ?? current
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
    next = tabs[(currentIndex - 1 + tabs.length) % tabs.length] ?? current
  } else if (event.key === 'Home') {
    next = tabs[0] ?? current
  } else if (event.key === 'End') {
    next = tabs[tabs.length - 1] ?? current
  }

  if (!next) return
  event.preventDefault()
  switchTab(next)
  await focusTab(next)
}

async function cancelCargo(id: string): Promise<void> {
  const confirmed = window.confirm(
    'Cancel this cargo listing? It will no longer be visible to other members.',
  )
  if (!confirmed) return
  actionError.value = null
  cancellingId.value = id
  const updated = await cargoStore.cancel(id)
  cancellingId.value = null
  if (!updated) {
    actionError.value = cargoStore.error ?? 'Could not cancel this cargo listing.'
    return
  }
  await loadCargo()
}

async function cancelShip(id: string): Promise<void> {
  const confirmed = window.confirm(
    'Cancel this ship listing? It will no longer be visible to other members.',
  )
  if (!confirmed) return
  actionError.value = null
  cancellingId.value = id
  const updated = await shipStore.cancel(id)
  cancellingId.value = null
  if (!updated) {
    actionError.value = shipStore.error ?? 'Could not cancel this ship listing.'
    return
  }
  await loadShip()
}

/* ------------------------------ countdown ------------------------------ */

const now = ref(Date.now())
let tickTimer: ReturnType<typeof setInterval> | null = null

function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const pad = (value: number): string => String(value).padStart(2, '0')
  if (hours > 0) return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
  return `${pad(minutes)}:${pad(seconds)}`
}

function acceptCountdown(iso: string): string {
  const end = Date.parse(iso)
  if (Number.isNaN(end)) return '00:00'
  return formatCountdown(end - now.value)
}

/* ------------------------------- actions ------------------------------- */

async function withdrawBid(id: string): Promise<void> {
  actionError.value = null
  actionPendingId.value = id
  const updated = await bidStore.withdraw(id)
  actionPendingId.value = null
  if (!updated) {
    actionError.value = bidStore.error ?? 'Could not withdraw this bid.'
  }
}

async function rejectDeal(id: string): Promise<void> {
  const reason = window.prompt('Reason for rejecting this deal?')
  if (reason === null) return
  if (!reason.trim()) {
    actionError.value = 'A reason is required to reject a deal.'
    return
  }
  actionError.value = null
  actionPendingId.value = id
  const updated = await dealStore.reject(id, reason.trim())
  actionPendingId.value = null
  if (!updated) {
    actionError.value = dealStore.error ?? 'Could not reject this deal.'
  }
}

async function completeDeal(id: string): Promise<void> {
  actionError.value = null
  actionPendingId.value = id
  const updated = await dealStore.complete(id)
  actionPendingId.value = null
  if (!updated) {
    actionError.value = dealStore.error ?? 'Could not complete this deal.'
  }
}

async function cancelDeal(id: string): Promise<void> {
  const reason = window.prompt('Reason for cancelling this deal?')
  if (reason === null) return
  if (!reason.trim()) {
    actionError.value = 'A reason is required to cancel a deal.'
    return
  }
  actionError.value = null
  actionPendingId.value = id
  const updated = await dealStore.cancel(id, reason.trim())
  actionPendingId.value = null
  if (!updated) {
    actionError.value = dealStore.error ?? 'Could not cancel this deal.'
  }
}

function dealCounterpartyId(deal: DealView): string | null {
  if (!currentUserId.value) return null
  const id = deal.buyerId === currentUserId.value ? deal.sellerId : deal.buyerId
  return id === currentUserId.value ? null : id
}

async function messageDealCounterparty(deal: DealView): Promise<void> {
  const userId = dealCounterpartyId(deal)
  if (!userId || messagePendingId.value) return
  actionError.value = null
  messagePendingId.value = deal.id
  const id = await messagesStore.startOrOpen({ userId, dealId: deal.id })
  messagePendingId.value = null
  if (id) {
    await router.push({ name: 'conversation', params: { id } })
    return
  }
  actionError.value = messagesStore.error ?? 'Could not start conversation.'
}

function openRatingForm(id: string): void {
  actionError.value = null
  ratingDealId.value = id
  ratingScore.value = 5
  ratingComment.value = ''
}

function closeRatingForm(): void {
  ratingDealId.value = null
  ratingComment.value = ''
  ratingScore.value = 5
}

async function submitRating(id: string): Promise<void> {
  if (ratingSubmittingId.value) return
  actionError.value = null
  ratingSubmittingId.value = id
  const payload = {
    score: Number(ratingScore.value),
    ...(ratingComment.value.trim() ? { comment: ratingComment.value.trim() } : {}),
  }
  const updated = await dealStore.rateDeal(id, payload)
  ratingSubmittingId.value = null
  if (!updated) {
    actionError.value = dealStore.error ?? 'Could not submit rating.'
    return
  }
  closeRatingForm()
}

function dismissError(): void {
  actionError.value = null
  if (activeTab.value === 'cargo') cargoStore.error = null
  else if (activeTab.value === 'ship') shipStore.error = null
  else if (activeTab.value === 'bids') bidStore.error = null
  else dealStore.error = null
}

watch(activeTab, () => {
  loadActive()
})

onMounted(() => {
  void loadCargo()
  tickTimer = setInterval(() => {
    now.value = Date.now()
  }, 1000)
})

onUnmounted(() => {
  if (tickTimer !== null) {
    clearInterval(tickTimer)
    tickTimer = null
  }
})
</script>

<template>
  <section class="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
    <div class="flex flex-col gap-2">
      <p class="text-xs font-semibold uppercase tracking-[0.16em] text-brand-strong dark:text-brand">
        My workspace
      </p>
      <h1 tabindex="-1" class="text-3xl font-bold tracking-[-0.03em] text-body sm:text-4xl">
        My listings
      </h1>
      <p class="max-w-2xl text-sm leading-relaxed text-muted">
        Manage the cargo and capacity you have posted, including listings that are closed or cancelled.
      </p>
    </div>

    <div
      class="mt-8 inline-flex max-w-full overflow-x-auto rounded-xl border border-hairline bg-surface-soft p-1"
      role="tablist"
      aria-label="Workspace sections"
    >
      <button
        id="my-listings-cargo-tab"
        ref="cargoTabRef"
        type="button"
        role="tab"
        :aria-selected="activeTab === 'cargo'"
        aria-controls="my-listings-cargo-panel"
        :tabindex="activeTab === 'cargo' ? 0 : -1"
        class="min-h-11 shrink-0 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        :class="
          activeTab === 'cargo'
            ? 'bg-surface text-body shadow-card'
            : 'text-muted hover:text-body'
        "
        @click="switchTab('cargo')"
        @keydown="onTabKeydown($event, 'cargo')"
      >
        My cargo
      </button>
      <button
        id="my-listings-ship-tab"
        ref="shipTabRef"
        type="button"
        role="tab"
        :aria-selected="activeTab === 'ship'"
        aria-controls="my-listings-ship-panel"
        :tabindex="activeTab === 'ship' ? 0 : -1"
        class="min-h-11 shrink-0 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        :class="
          activeTab === 'ship'
            ? 'bg-surface text-body shadow-card'
            : 'text-muted hover:text-body'
        "
        @click="switchTab('ship')"
        @keydown="onTabKeydown($event, 'ship')"
      >
        My ships
      </button>
      <button
        id="my-listings-bids-tab"
        ref="bidsTabRef"
        type="button"
        role="tab"
        :aria-selected="activeTab === 'bids'"
        aria-controls="my-listings-bids-panel"
        :tabindex="activeTab === 'bids' ? 0 : -1"
        class="min-h-11 shrink-0 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        :class="
          activeTab === 'bids'
            ? 'bg-surface text-body shadow-card'
            : 'text-muted hover:text-body'
        "
        @click="switchTab('bids')"
        @keydown="onTabKeydown($event, 'bids')"
      >
        My bids
      </button>
      <button
        id="my-listings-deals-tab"
        ref="dealsTabRef"
        type="button"
        role="tab"
        :aria-selected="activeTab === 'deals'"
        aria-controls="my-listings-deals-panel"
        :tabindex="activeTab === 'deals' ? 0 : -1"
        class="min-h-11 shrink-0 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        :class="
          activeTab === 'deals'
            ? 'bg-surface text-body shadow-card'
            : 'text-muted hover:text-body'
        "
        @click="switchTab('deals')"
        @keydown="onTabKeydown($event, 'deals')"
      >
        My deals
      </button>
    </div>

    <Transition name="fade">
      <Toast
        v-if="actionError || listError"
        class="mt-6"
        :message="actionError ?? listError ?? ''"
        tone="error"
        dismissible
        @dismiss="dismissError"
      />
    </Transition>

    <div
      id="my-listings-cargo-panel"
      role="tabpanel"
      aria-labelledby="my-listings-cargo-tab"
      class="mt-6"
      :hidden="activeTab !== 'cargo'"
    >
      <div v-if="loading && cargoItems.length === 0" class="space-y-4" role="status">
        <p class="sr-only">Loading your cargo listings…</p>
        <BaseCard v-for="n in 3" :key="n" padding="md">
          <SkeletonBlock width="35%" height="0.9rem" />
          <SkeletonBlock class="mt-3" width="60%" height="1.2rem" />
          <SkeletonBlock class="mt-4" width="100%" height="2.5rem" />
        </BaseCard>
      </div>

      <div
        v-else-if="!listError && cargoItems.length === 0"
        class="rounded-card border border-dashed border-hairline px-6 py-14 text-center"
      >
        <p class="text-base font-semibold text-body">You haven't posted any cargo yet.</p>
        <p class="mt-2 text-sm text-muted">Post cargo so ship owners can find matching capacity.</p>
        <RouterLink
          to="/cargos/new"
          class="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-brand px-5 text-sm font-semibold text-ink shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:bg-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
        >
          Post cargo
        </RouterLink>
      </div>

      <ul v-else class="space-y-4">
        <li v-for="cargo in cargoItems" :key="cargo.id">
          <BaseCard padding="md">
            <div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-3">
                  <p class="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                    Cargo · {{ formatType(cargo.type) }}
                  </p>
                  <StatusBadge :status="cargo.status" />
                </div>
                <RouterLink
                  :to="`/cargos/${cargo.id}`"
                  class="mt-1 block text-base font-bold text-body hover:text-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:hover:text-brand"
                >
                  {{ cargoRoute(cargo) }}
                </RouterLink>
                <p class="mt-1 text-sm text-muted">
                  {{ cargo.weight }} t · Arrival {{ formatDate(cargo.arrivalDate) }}
                </p>
              </div>
              <div class="flex shrink-0 flex-wrap gap-3">
                <RouterLink
                  :to="`/cargos/${cargo.id}/edit`"
                  class="inline-flex min-h-11 items-center justify-center rounded-xl border border-hairline bg-surface px-4 text-sm font-semibold text-body shadow-card transition-all hover:-translate-y-0.5 hover:border-brand/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                >
                  Edit
                </RouterLink>
                <BaseButton
                  variant="danger"
                  size="sm"
                  :loading="cancellingId === cargo.id"
                  :disabled="cargo.status === 'CANCELLED'"
                  @click="cancelCargo(cargo.id)"
                >
                  {{ cargo.status === 'CANCELLED' ? 'Cancelled' : 'Cancel' }}
                </BaseButton>
              </div>
            </div>
          </BaseCard>
        </li>
      </ul>
    </div>

    <div
      id="my-listings-ship-panel"
      role="tabpanel"
      aria-labelledby="my-listings-ship-tab"
      class="mt-6"
      :hidden="activeTab !== 'ship'"
    >
      <div v-if="loading && shipItems.length === 0" class="space-y-4" role="status">
        <p class="sr-only">Loading your ship listings…</p>
        <BaseCard v-for="n in 3" :key="n" padding="md">
          <SkeletonBlock width="35%" height="0.9rem" />
          <SkeletonBlock class="mt-3" width="60%" height="1.2rem" />
          <SkeletonBlock class="mt-4" width="100%" height="2.5rem" />
        </BaseCard>
      </div>

      <div
        v-else-if="!listError && shipItems.length === 0"
        class="rounded-card border border-dashed border-hairline px-6 py-14 text-center"
      >
        <p class="text-base font-semibold text-body">You haven't posted any ship capacity yet.</p>
        <p class="mt-2 text-sm text-muted">Post capacity so cargo owners can find your vessel.</p>
        <RouterLink
          to="/ships/new"
          class="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-brand px-5 text-sm font-semibold text-ink shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:bg-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
        >
          Post capacity
        </RouterLink>
      </div>

      <ul v-else class="space-y-4">
        <li v-for="ship in shipItems" :key="ship.id">
          <BaseCard padding="md">
            <div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-3">
                  <p class="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                    Ship · {{ formatType(ship.type) }}
                  </p>
                  <StatusBadge :status="ship.status" />
                </div>
                <RouterLink
                  :to="`/ships/${ship.id}`"
                  class="mt-1 block text-base font-bold text-body hover:text-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:hover:text-brand"
                >
                  {{ shipRoute(ship) }}
                </RouterLink>
                <p class="mt-1 text-sm text-muted">
                  {{ ship.availableSpace }} t available · Departure {{ formatDate(ship.departureDate) }}
                </p>
              </div>
              <div class="flex shrink-0 flex-wrap gap-3">
                <RouterLink
                  :to="`/ships/${ship.id}/edit`"
                  class="inline-flex min-h-11 items-center justify-center rounded-xl border border-hairline bg-surface px-4 text-sm font-semibold text-body shadow-card transition-all hover:-translate-y-0.5 hover:border-brand/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                >
                  Edit
                </RouterLink>
                <BaseButton
                  variant="danger"
                  size="sm"
                  :loading="cancellingId === ship.id"
                  :disabled="ship.status === 'CANCELLED'"
                  @click="cancelShip(ship.id)"
                >
                  {{ ship.status === 'CANCELLED' ? 'Cancelled' : 'Cancel' }}
                </BaseButton>
              </div>
            </div>
          </BaseCard>
        </li>
      </ul>
    </div>

    <!-- My bids -->
    <div
      id="my-listings-bids-panel"
      role="tabpanel"
      aria-labelledby="my-listings-bids-tab"
      class="mt-6"
      :hidden="activeTab !== 'bids'"
    >
      <div v-if="loading && bidItems.length === 0" class="space-y-4" role="status">
        <p class="sr-only">Loading your bids…</p>
        <BaseCard v-for="n in 3" :key="n" padding="md">
          <SkeletonBlock width="35%" height="0.9rem" />
          <SkeletonBlock class="mt-3" width="60%" height="1.2rem" />
        </BaseCard>
      </div>

      <div
        v-else-if="!listError && bidItems.length === 0"
        class="rounded-card border border-dashed border-hairline px-6 py-14 text-center"
      >
        <p class="text-base font-semibold text-body">You haven't placed any bids yet.</p>
        <p class="mt-2 text-sm text-muted">Bid on an open auction to place your sealed offer.</p>
      </div>

      <ul v-else class="space-y-4">
        <li v-for="bid in bidItems" :key="bid.id">
          <BaseCard padding="md">
            <div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-3">
                  <p class="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                    Bid
                  </p>
                  <span
                    class="inline-flex items-center rounded-full border border-hairline bg-surface-soft px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em]"
                    :class="
                      bid.status === 'ACTIVE'
                        ? 'border-brand/30 text-brand-strong dark:text-brand'
                        : 'text-muted'
                    "
                  >
                    {{ bid.status }}
                  </span>
                  <span
                    v-if="isBidMineItem(bid) && bid.deal"
                    class="inline-flex items-center rounded-full border border-hairline bg-surface-soft px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted"
                  >
                    Deal · {{ bid.deal.status }}
                  </span>
                </div>
                <RouterLink
                  v-if="isBidMineItem(bid)"
                  :to="listingRoute(bid.listing.kind, bid.listing.id)"
                  class="mt-1 block text-base font-bold text-body hover:text-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:hover:text-brand"
                >
                  {{ (bid.listing.from ?? '—') + ' → ' + (bid.listing.to ?? '—') }}
                </RouterLink>
                <p class="mt-1 font-mono text-sm font-semibold tabular-nums text-body">
                  {{ bid.price }}
                </p>
                <p class="mt-1 text-sm text-muted">Placed {{ formatDate(bid.createdAt) }}</p>
              </div>
              <div v-if="bid.status === 'ACTIVE'" class="flex shrink-0 flex-wrap gap-3">
                <BaseButton
                  variant="danger"
                  size="sm"
                  :loading="actionPendingId === bid.id"
                  @click="withdrawBid(bid.id)"
                >
                  Withdraw
                </BaseButton>
              </div>
            </div>
          </BaseCard>
        </li>
      </ul>
    </div>

    <!-- My deals -->
    <div
      id="my-listings-deals-panel"
      role="tabpanel"
      aria-labelledby="my-listings-deals-tab"
      class="mt-6"
      :hidden="activeTab !== 'deals'"
    >
      <div v-if="loading && dealItems.length === 0" class="space-y-4" role="status">
        <p class="sr-only">Loading your deals…</p>
        <BaseCard v-for="n in 3" :key="n" padding="md">
          <SkeletonBlock width="35%" height="0.9rem" />
          <SkeletonBlock class="mt-3" width="60%" height="1.2rem" />
        </BaseCard>
      </div>

      <div
        v-else-if="!listError && dealItems.length === 0"
        class="rounded-card border border-dashed border-hairline px-6 py-14 text-center"
      >
        <p class="text-base font-semibold text-body">No deals yet.</p>
        <p class="mt-2 text-sm text-muted">When a bid is accepted, the deal appears here.</p>
      </div>

      <ul v-else class="space-y-4">
        <li v-for="deal in dealItems" :key="deal.id">
          <BaseCard padding="md">
            <div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-3">
                  <p class="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                    Deal
                  </p>
                  <span
                    class="inline-flex items-center rounded-full border border-hairline bg-surface-soft px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em]"
                    :class="
                      deal.status === 'ACCEPTED' || deal.status === 'COMPLETED'
                        ? 'border-brand/30 text-brand-strong dark:text-brand'
                        : 'text-muted'
                    "
                  >
                    {{ deal.status }}
                  </span>
                </div>
                <RouterLink
                  :to="listingRoute(deal.listing.kind, deal.listing.id)"
                  class="mt-1 block text-base font-bold text-body hover:text-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:hover:text-brand"
                >
                  {{ (deal.listing.from ?? '—') + ' → ' + (deal.listing.to ?? '—') }}
                </RouterLink>
                <p class="mt-1 font-mono text-sm font-semibold tabular-nums text-body">
                  {{ deal.price }}
                </p>
                <p v-if="deal.status === 'PROPOSED'" class="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm text-muted">
                  <span class="font-semibold text-body">Accept by</span>
                  <time :datetime="deal.acceptBy" class="font-mono tabular-nums">
                    {{ acceptCountdown(deal.acceptBy) }}
                    <span class="sr-only">Accept by {{ deal.acceptBy }}</span>
                  </time>
                </p>
                <p v-if="deal.myRating" class="mt-2 text-sm font-semibold text-brand-strong dark:text-brand">
                  You rated {{ deal.myRating.score }}/5
                </p>
              </div>
              <div class="flex shrink-0 flex-wrap gap-3">
                <BaseButton
                  v-if="dealCounterpartyId(deal)"
                  variant="secondary"
                  size="sm"
                  :loading="messagePendingId === deal.id"
                  @click="messageDealCounterparty(deal)"
                >
                  Message
                </BaseButton>
                <BaseButton
                  v-if="
                    deal.status === 'PROPOSED' &&
                    currentUserId !== null &&
                    deal.sellerId === currentUserId
                  "
                  variant="danger"
                  size="sm"
                  :loading="actionPendingId === deal.id"
                  @click="rejectDeal(deal.id)"
                >
                  Reject
                </BaseButton>
                <BaseButton
                  v-if="deal.status === 'ACCEPTED'"
                  variant="primary"
                  size="sm"
                  :loading="actionPendingId === deal.id"
                  @click="completeDeal(deal.id)"
                >
                  Complete
                </BaseButton>
                <BaseButton
                  v-if="deal.status !== 'COMPLETED' && deal.status !== 'CANCELLED'"
                  variant="secondary"
                  size="sm"
                  :loading="actionPendingId === deal.id"
                  @click="cancelDeal(deal.id)"
                >
                  Cancel
                </BaseButton>
                <BaseButton
                  v-if="deal.status === 'COMPLETED' && deal.canRate && ratingDealId !== deal.id"
                  variant="primary"
                  size="sm"
                  class="min-h-11"
                  @click="openRatingForm(deal.id)"
                >
                  Rate counterparty
                </BaseButton>
              </div>
            </div>

            <form
              v-if="deal.status === 'COMPLETED' && deal.canRate && ratingDealId === deal.id"
              class="mt-4 space-y-3 rounded-xl border border-hairline bg-surface-soft p-4"
              @submit.prevent="submitRating(deal.id)"
            >
              <p class="text-sm font-semibold text-body">Rate this counterparty</p>
              <label class="block text-sm text-muted">
                <span class="mb-1 block font-medium text-body">Score</span>
                <select
                  v-model.number="ratingScore"
                  aria-label="Score"
                  class="min-h-11 w-full rounded-xl border border-hairline bg-surface px-3 text-sm text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <option v-for="n in [5, 4, 3, 2, 1]" :key="n" :value="n">{{ n }} / 5</option>
                </select>
              </label>
              <label class="block text-sm text-muted">
                <span class="mb-1 block font-medium text-body">Comment (optional)</span>
                <textarea
                  v-model="ratingComment"
                  aria-label="Comment (optional)"
                  rows="3"
                  maxlength="1000"
                  class="w-full rounded-xl border border-hairline bg-surface px-3 py-2 text-sm text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  placeholder="Optional note (kept private)"
                />
              </label>
              <div class="flex flex-wrap gap-3">
                <BaseButton
                  type="button"
                  variant="primary"
                  size="sm"
                  :loading="ratingSubmittingId === deal.id"
                  @click="submitRating(deal.id)"
                >
                  Submit rating
                </BaseButton>
                <BaseButton type="button" variant="secondary" size="sm" @click="closeRatingForm()">
                  Cancel
                </BaseButton>
              </div>
            </form>
          </BaseCard>
        </li>
      </ul>
    </div>
  </section>
</template>
