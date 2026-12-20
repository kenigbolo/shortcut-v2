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
import { useCargoStore } from '@/stores/cargo'
import { useMatchStore } from '@/stores/matches'

const route = useRoute()
const router = useRouter()
const cargoStore = useCargoStore()
const matchStore = useMatchStore()
const auth = useAuthStore()

const id = computed(() => String(route.params.id))
const listing = computed(() =>
  cargoStore.current?.id === id.value ? cargoStore.current : null,
)
const isOwner = computed(() => Boolean(auth.user && listing.value?.ownerId === auth.user.id))
const cancelError = ref<string | null>(null)

const typeLabel = computed(() => formatType(listing.value?.type ?? ''))
const ownerUsername = computed(() => listing.value?.owner?.username ?? 'Unknown')

const details = computed(() => {
  const cargo = listing.value
  if (!cargo) return []
  return [
    { label: 'Cargo type', value: typeLabel.value },
    { label: 'Weight', value: `${cargo.weight} t` },
    { label: 'Volume', value: cargo.volume ? `${cargo.volume} m³` : 'Not provided' },
    { label: 'Density', value: cargo.density ? `${cargo.density} kg/m³` : 'Not provided' },
    { label: 'Arrival date', value: formatDate(cargo.arrivalDate) },
    { label: 'Posted', value: formatDate(cargo.createdAt) },
    { label: 'Last updated', value: formatDate(cargo.updatedAt) },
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
  void cargoStore.fetchOne(id.value)
  void matchStore.fetchCargoMatches(id.value)
}

function refreshMatches(): void {
  void matchStore.fetchCargoMatches(id.value, true)
}

async function cancel(): Promise<void> {
  if (!listing.value) return
  const confirmed = window.confirm(
    'Cancel this cargo listing? It will no longer be visible to other members.',
  )
  if (!confirmed) return

  cancelError.value = null
  const updated = await cargoStore.cancel(id.value)
  if (!updated) {
    cancelError.value = cargoStore.error ?? 'Could not cancel this cargo listing.'
    return
  }
  await router.push('/my-listings')
}

onMounted(load)
</script>

<template>
  <section class="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
    <RouterLink
      to="/cargos"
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
      Back to cargo
    </RouterLink>

    <div v-if="cargoStore.loading && !listing" class="mt-8 space-y-4">
      <BaseCard padding="lg">
        <SkeletonBlock width="35%" height="1rem" />
        <SkeletonBlock class="mt-5" width="70%" height="2rem" />
        <SkeletonBlock class="mt-8" width="100%" height="8rem" />
      </BaseCard>
    </div>

    <BaseCard v-else-if="cargoStore.error && !listing" padding="lg" class="mt-8">
      <Toast :message="cargoStore.error" tone="error" />
      <h1 class="mt-5 text-2xl font-bold text-body">We could not load this listing.</h1>
      <p class="mt-2 text-sm text-muted">Check your connection, then try again.</p>
      <BaseButton class="mt-5" :loading="cargoStore.loading" @click="load">Try again</BaseButton>
    </BaseCard>

    <BaseCard v-else-if="!listing" padding="lg" class="mt-8">
      <h1 class="text-2xl font-bold text-body">This cargo listing is not available.</h1>
      <p class="mt-2 text-sm text-muted">It may have been cancelled or removed.</p>
      <RouterLink
        to="/cargos"
        class="mt-5 inline-flex min-h-11 items-center rounded-xl bg-brand px-5 text-sm font-semibold text-ink"
      >
        Browse cargo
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
              {{ listing.presentPort.name }} → {{ listing.destinationPort.name }}
            </h1>
            <StatusBadge :status="listing.status" />
          </div>
          <p class="mt-2 text-sm text-muted">
            {{ listing.presentPort.country }} to {{ listing.destinationPort.country }} ·
            Posted by @{{ ownerUsername }}
          </p>
        </div>
        <div v-if="isOwner" class="flex flex-wrap gap-3">
          <RouterLink
            :to="`/cargos/${listing.id}/edit`"
            class="inline-flex min-h-11 items-center justify-center rounded-xl border border-hairline bg-surface px-5 text-sm font-semibold text-body shadow-card transition-all hover:-translate-y-0.5 hover:border-brand/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            Edit
          </RouterLink>
          <BaseButton variant="danger" :loading="cargoStore.loading" @click="cancel">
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

          <div class="mt-6 border-t border-hairline pt-5">
            <h3 class="text-sm font-bold text-body">Description</h3>
            <p class="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted">
              {{ listing.description ?? 'No description provided.' }}
            </p>
          </div>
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
                <p class="text-xs text-muted">{{ listing.presentPort.country }} · Origin</p>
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
                <p class="text-sm font-semibold text-body">{{ listing.destinationPort.name }}</p>
                <p class="text-xs text-muted">{{ listing.destinationPort.country }} · Destination</p>
              </div>
            </div>
          </BaseCard>

          <AuctionPanel
            v-if="listing.auction"
            :listing-id="id"
            kind="cargo"
            :owner-id="listing.ownerId"
            :auction-id="listing.auction.id"
          />
        </div>
      </div>

      <div class="mt-4">
        <MatchRecommendations
          kind="cargo"
          :items="matchStore.cargoMatches"
          :loading="matchStore.loading"
          :error="matchStore.error"
          @refresh="refreshMatches"
        />
      </div>
    </template>
  </section>
</template>
