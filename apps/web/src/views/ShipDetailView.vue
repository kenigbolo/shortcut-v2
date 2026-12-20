<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AuctionPanel from '@/components/AuctionPanel.vue'
import BaseButton from '@/components/BaseButton.vue'
import BaseCard from '@/components/BaseCard.vue'
import MatchRecommendations from '@/components/MatchRecommendations.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import Toast from '@/components/Toast.vue'
import { useAuthStore } from '@/stores/auth'
import { useMatchStore } from '@/stores/matches'
import { useShipStore } from '@/stores/ship'

const route = useRoute()
const router = useRouter()
const shipStore = useShipStore()
const matchStore = useMatchStore()
const auth = useAuthStore()

const id = computed(() => String(route.params.id))
const listing = computed(() =>
  shipStore.current?.id === id.value ? shipStore.current : null,
)
const isOwner = computed(() => Boolean(auth.user && listing.value?.ownerId === auth.user.id))
const cancelError = ref<string | null>(null)

const typeLabel = computed(() => formatType(listing.value?.type ?? ''))
const ownerUsername = computed(() => listing.value?.owner?.username ?? 'Unknown')
const destination = computed(() => listing.value?.destinationPort ?? null)

const details = computed(() => {
  const ship = listing.value
  if (!ship) return []
  return [
    { label: 'Ship type', value: typeLabel.value },
    { label: 'Gross tonne', value: `${ship.grossTonne} GT` },
    { label: 'Dead weight', value: `${ship.deadWeight} t` },
    { label: 'Available space', value: `${ship.availableSpace} t` },
    { label: 'IMO number', value: ship.imo ?? 'Not provided' },
    { label: 'Asking price', value: ship.price ?? 'Not provided' },
    { label: 'Departure date', value: formatDate(ship.departureDate) },
    { label: 'Posted', value: formatDate(ship.createdAt) },
    { label: 'Last updated', value: formatDate(ship.updatedAt) },
  ]
})

function formatType(value: string): string {
  const words = value.toLowerCase().split('_')
  return `${words[0]?.charAt(0).toUpperCase() ?? ''}${words[0]?.slice(1) ?? ''} ${words.slice(1).join(' ')}`.trim()
}

function formatDate(value: string): string {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(parsed)
}

function load(): void {
  void shipStore.fetchOne(id.value)
  void matchStore.fetchShipMatches(id.value)
}

function refreshMatches(): void {
  void matchStore.fetchShipMatches(id.value, true)
}

async function cancel(): Promise<void> {
  if (!listing.value) return
  const confirmed = window.confirm(
    'Cancel this ship listing? It will no longer be visible to other members.',
  )
  if (!confirmed) return

  cancelError.value = null
  const updated = await shipStore.cancel(id.value)
  if (!updated) {
    cancelError.value = shipStore.error ?? 'Could not cancel this ship listing.'
    return
  }
  await router.push('/my-listings')
}

onMounted(load)
</script>

<template>
  <section class="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
    <RouterLink
      to="/ships"
      class="inline-flex min-h-11 items-center gap-2 rounded-xl text-sm font-semibold text-muted transition-colors hover:text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      <svg
        class="h-4 w-4"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M19 12H5m6 6-6-6 6-6" />
      </svg>
      Back to ships
    </RouterLink>

    <div v-if="shipStore.loading && !listing" class="mt-8 space-y-4">
      <BaseCard padding="lg">
        <SkeletonBlock width="35%" height="1rem" />
        <SkeletonBlock class="mt-5" width="70%" height="2rem" />
        <SkeletonBlock class="mt-8" width="100%" height="8rem" />
      </BaseCard>
    </div>

    <BaseCard v-else-if="shipStore.error && !listing" padding="lg" class="mt-8">
      <Toast :message="shipStore.error" tone="error" />
      <h1 class="mt-5 text-2xl font-bold text-body">We could not load this listing.</h1>
      <p class="mt-2 text-sm text-muted">Check your connection, then try again.</p>
      <BaseButton class="mt-5" :loading="shipStore.loading" @click="load">Try again</BaseButton>
    </BaseCard>

    <BaseCard v-else-if="!listing" padding="lg" class="mt-8">
      <h1 class="text-2xl font-bold text-body">This ship listing is not available.</h1>
      <p class="mt-2 text-sm text-muted">It may have been cancelled or removed.</p>
      <RouterLink
        to="/ships"
        class="mt-5 inline-flex min-h-11 items-center rounded-xl bg-brand px-5 text-sm font-semibold text-ink"
      >
        Browse ships
      </RouterLink>
    </BaseCard>

    <template v-else-if="listing">
      <Transition name="fade">
        <Toast
          v-if="cancelError"
          class="mt-6"
          :message="cancelError"
          tone="error"
          dismissible
          @dismiss="cancelError = null"
        />
      </Transition>

      <div class="mt-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div class="flex flex-wrap items-center gap-3">
            <h1 tabindex="-1" class="text-3xl font-bold tracking-[-0.03em] text-body sm:text-4xl">
              {{ listing.presentPort.name }} → {{ destination?.name ?? 'Destination open' }}
            </h1>
            <StatusBadge :status="listing.status" />
          </div>
          <p class="mt-2 text-sm text-muted">
            {{ listing.presentPort.country }}<span v-if="destination"> to {{ destination.country }}</span>
            · Posted by @{{ ownerUsername }}
          </p>
        </div>
        <div v-if="isOwner" class="flex flex-wrap gap-3">
          <RouterLink
            :to="`/ships/${listing.id}/edit`"
            class="inline-flex min-h-11 items-center justify-center rounded-xl border border-hairline bg-surface px-5 text-sm font-semibold text-body shadow-card transition-all hover:-translate-y-0.5 hover:border-brand/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            Edit
          </RouterLink>
          <BaseButton variant="danger" :loading="shipStore.loading" @click="cancel">
            Cancel listing
          </BaseButton>
        </div>
      </div>

      <div class="mt-8 grid gap-4 lg:grid-cols-[1.4fr_0.6fr]">
        <BaseCard padding="lg">
          <h2 class="text-lg font-bold text-body">Listing details</h2>
          <dl class="mt-5 grid gap-3 sm:grid-cols-2">
            <div
              v-for="row in details"
              :key="row.label"
              class="rounded-xl border border-hairline bg-surface-soft px-4 py-3"
            >
              <dt class="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                {{ row.label }}
              </dt>
              <dd class="mt-1 text-sm font-semibold text-body">{{ row.value }}</dd>
            </div>
          </dl>
        </BaseCard>

        <div class="space-y-4">
          <BaseCard padding="lg">
            <h2 class="text-sm font-bold uppercase tracking-[0.12em] text-muted">Route</h2>
            <div class="mt-4 flex items-start gap-3">
              <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sea text-brand" aria-hidden="true">
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 3v14m0 0 4-4m-4 4-4-4M4 17c2 1.5 4 2 8 2s6-.5 8-2" />
                  <circle cx="12" cy="7" r="2" />
                </svg>
              </span>
              <div>
                <p class="text-sm font-semibold text-body">{{ listing.presentPort.name }}</p>
                <p class="text-xs text-muted">{{ listing.presentPort.country }} · Current port</p>
              </div>
            </div>
            <div class="ml-4 h-6 border-l border-dashed border-hairline" aria-hidden="true" />
            <div class="flex items-start gap-3">
              <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-strong dark:text-brand" aria-hidden="true">
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 21V7m0 0-4 4m4-4 4 4M4 7c2-1.5 4-2 8-2s6 .5 8 2" />
                  <circle cx="12" cy="17" r="2" />
                </svg>
              </span>
              <div>
                <p class="text-sm font-semibold text-body">
                  {{ destination?.name ?? 'Destination open' }}
                </p>
                <p class="text-xs text-muted">
                  {{ destination ? `${destination.country} · Planned destination` : 'No destination set' }}
                </p>
              </div>
            </div>
          </BaseCard>

          <AuctionPanel
            v-if="listing.auction"
            :listing-id="id"
            kind="ship"
            :owner-id="listing.ownerId"
            :auction-id="listing.auction.id"
          />
        </div>
      </div>

      <div class="mt-4">
        <MatchRecommendations
          kind="ship"
          :items="matchStore.shipMatches"
          :loading="matchStore.loading"
          :error="matchStore.error"
          @refresh="refreshMatches"
        />
      </div>
    </template>
  </section>
</template>
