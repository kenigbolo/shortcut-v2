<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import BaseButton from '@/components/BaseButton.vue'
import BaseCard from '@/components/BaseCard.vue'
import FilterBar from '@/components/FilterBar.vue'
import ListingCard from '@/components/ListingCard.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import Toast from '@/components/Toast.vue'
import { useAuthStore } from '@/stores/auth'
import { usePortsStore } from '@/stores/ports'
import { useShipStore } from '@/stores/ship'
import type { CargoFilters, ShipFilters } from '@/types/api'

const shipStore = useShipStore()
const portsStore = usePortsStore()
const auth = useAuthStore()

const filters = ref<ShipFilters>({ status: 'OPEN' })
const page = ref(1)

const pageCount = computed(() =>
  Math.max(1, Math.ceil(shipStore.total / (shipStore.limit || 20))),
)
const canPost = computed(() => auth.user?.role === 'SHIP_OWNER')

function load(): void {
  void shipStore.fetchList({ ...filters.value, page: page.value, limit: 20 })
}

function onFilters(next: CargoFilters | ShipFilters): void {
  filters.value = next as ShipFilters
}

function onSearch(next: CargoFilters | ShipFilters): void {
  filters.value = next as ShipFilters
  page.value = 1
  load()
}

function goTo(nextPage: number): void {
  if (nextPage < 1 || nextPage > pageCount.value || nextPage === page.value) return
  page.value = nextPage
  load()
}

function clearFilters(): void {
  filters.value = { status: 'OPEN' }
  page.value = 1
  load()
}

onMounted(() => {
  load()
  void portsStore.fetchPorts(100)
})
</script>

<template>
  <section class="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
    <div class="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
      <div class="flex flex-col gap-2">
        <p class="text-xs font-semibold uppercase tracking-[0.16em] text-brand-strong dark:text-brand">
          Marketplace
        </p>
        <h1 tabindex="-1" class="text-3xl font-bold tracking-[-0.03em] text-body sm:text-4xl">
          Space available for cargo
        </h1>
        <p class="max-w-2xl text-sm leading-relaxed text-muted">
          Browse open vessel capacity, narrow it down by route, ship type and space, then open a
          listing for the full details.
        </p>
      </div>
      <RouterLink
        v-if="canPost"
        to="/ships/new"
        class="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-brand px-5 text-sm font-semibold text-ink shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:bg-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
      >
        Post capacity
      </RouterLink>
    </div>

    <div class="mt-8">
      <FilterBar
        mode="ship"
        :filters="filters"
        :ports="portsStore.ports"
        :loading="shipStore.loading"
        @update:filters="onFilters"
        @search="onSearch"
      />
    </div>

    <Transition name="fade">
      <Toast
        v-if="shipStore.error"
        class="mt-6"
        :message="shipStore.error"
        tone="error"
        dismissible
        @dismiss="shipStore.error = null"
      />
    </Transition>

    <div
      v-if="shipStore.loading && shipStore.items.length === 0"
      class="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
      role="status"
    >
      <p class="sr-only">Loading ship listings…</p>
      <BaseCard v-for="n in 6" :key="n" padding="md">
        <SkeletonBlock width="40%" height="0.8rem" />
        <SkeletonBlock class="mt-4" width="80%" height="1.2rem" />
        <SkeletonBlock class="mt-6" width="100%" height="3.5rem" />
        <SkeletonBlock class="mt-4" width="45%" height="1rem" />
      </BaseCard>
    </div>

    <div
      v-else-if="!shipStore.error && shipStore.items.length === 0"
      class="mt-8 rounded-card border border-dashed border-hairline px-6 py-14 text-center"
    >
      <p class="text-base font-semibold text-body">No ship listings match these filters.</p>
      <p class="mt-2 text-sm text-muted">Try a different route, ship type or space range.</p>
      <BaseButton variant="secondary" class="mt-5" @click="clearFilters">Clear filters</BaseButton>
    </div>

    <div v-else class="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <ListingCard
        v-for="listing in shipStore.items"
        :key="listing.id"
        type="ship"
        :listing="listing"
      />
    </div>

    <nav
      v-if="pageCount > 1 && !shipStore.error"
      class="mt-10 flex flex-col items-center justify-between gap-4 border-t border-hairline pt-6 sm:flex-row"
      aria-label="Ship listing pages"
    >
      <p class="text-sm text-muted" aria-live="polite">
        Page {{ page }} of {{ pageCount }} · {{ shipStore.total }} listings
      </p>
      <div class="flex items-center gap-3">
        <BaseButton
          variant="secondary"
          size="sm"
          :disabled="page <= 1"
          @click="goTo(page - 1)"
        >
          Previous
        </BaseButton>
        <BaseButton
          variant="secondary"
          size="sm"
          :disabled="page >= pageCount"
          @click="goTo(page + 1)"
        >
          Next
        </BaseButton>
      </div>
    </nav>
  </section>
</template>
