<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import BaseButton from '@/components/BaseButton.vue'
import BaseCard from '@/components/BaseCard.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import Toast from '@/components/Toast.vue'
import { useCargoStore } from '@/stores/cargo'
import { useShipStore } from '@/stores/ship'
import type { Cargo, Ship } from '@/types/api'

type Tab = 'cargo' | 'ship'

const tabs: Tab[] = ['cargo', 'ship']

const cargoStore = useCargoStore()
const shipStore = useShipStore()

const activeTab = ref<Tab>('cargo')
const actionError = ref<string | null>(null)
const cancellingId = ref<string | null>(null)
const cargoTabRef = ref<HTMLButtonElement | null>(null)
const shipTabRef = ref<HTMLButtonElement | null>(null)

const cargoItems = computed(() => cargoStore.items)
const shipItems = computed(() => shipStore.items)

const loading = computed(() =>
  activeTab.value === 'cargo' ? cargoStore.loading : shipStore.loading,
)

const listError = computed(() =>
  activeTab.value === 'cargo' ? cargoStore.error : shipStore.error,
)

function tabRef(tab: Tab): HTMLButtonElement | null {
  return tab === 'cargo' ? cargoTabRef.value : shipTabRef.value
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

function loadActive(): void {
  actionError.value = null
  if (activeTab.value === 'cargo') void loadCargo()
  else void loadShip()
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
    next = 'cargo'
  } else if (event.key === 'End') {
    next = 'ship'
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

function dismissError(): void {
  actionError.value = null
  if (activeTab.value === 'cargo') cargoStore.error = null
  else shipStore.error = null
}

watch(activeTab, () => {
  loadActive()
})

onMounted(() => {
  void loadCargo()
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
      class="mt-8 inline-flex rounded-xl border border-hairline bg-surface-soft p-1"
      role="tablist"
      aria-label="Listing type"
    >
      <button
        id="my-listings-cargo-tab"
        ref="cargoTabRef"
        type="button"
        role="tab"
        :aria-selected="activeTab === 'cargo'"
        aria-controls="my-listings-cargo-panel"
        :tabindex="activeTab === 'cargo' ? 0 : -1"
        class="min-h-11 rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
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
        class="min-h-11 rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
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
  </section>
</template>
