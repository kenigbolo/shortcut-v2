<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import BaseCard from '@/components/BaseCard.vue'
import ScorePending from '@/components/ScorePending.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import type { Cargo, ListingPort, Ship } from '@/types/api'

const props = defineProps<{
  listing: Cargo | Ship
  type: 'cargo' | 'ship'
}>()

const detailPath = computed(() =>
  props.type === 'cargo' ? `/cargos/${props.listing.id}` : `/ships/${props.listing.id}`,
)

const typeLabel = computed(() => formatType(props.listing.type))

const destination = computed<ListingPort | null>(() =>
  props.type === 'cargo'
    ? (props.listing as Cargo).destinationPort
    : (props.listing as Ship).destinationPort,
)

const measure = computed(() => {
  if (props.type === 'cargo') {
    return { label: 'Weight', value: `${(props.listing as Cargo).weight} t` }
  }
  return { label: 'Available space', value: `${(props.listing as Ship).availableSpace} t` }
})

const date = computed(() => {
  const raw =
    props.type === 'cargo'
      ? (props.listing as Cargo).arrivalDate
      : (props.listing as Ship).departureDate
  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime())) return raw
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(parsed)
})

function formatType(value: string): string {
  const words = value.toLowerCase().split('_')
  return `${words[0]?.charAt(0).toUpperCase() ?? ''}${words[0]?.slice(1) ?? ''} ${words.slice(1).join(' ')}`.trim()
}
</script>

<template>
  <RouterLink
    :to="detailPath"
    class="group block rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
  >
    <BaseCard
      padding="md"
      class="h-full transition-all duration-200 ease-out group-hover:-translate-y-1 group-hover:shadow-float"
    >
      <div class="flex items-start justify-between gap-3">
        <div class="flex min-w-0 items-center gap-3">
          <span
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sea text-brand"
            aria-hidden="true"
          >
            <svg
              v-if="type === 'cargo'"
              class="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M3 8h18v11H3zM7 8V5h10v3M3 19l2 2h14l2-2" />
            </svg>
            <svg
              v-else
              class="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M3 16h18l-2 4H5l-2-4ZM6 16V9h12v7M9 9V5h6v4M12 3v2" />
            </svg>
          </span>
          <div class="min-w-0">
            <p class="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
              {{ type === 'cargo' ? 'Cargo' : 'Ship' }} · {{ typeLabel }}
            </p>
            <p class="mt-0.5 truncate text-base font-bold text-body">
              {{ listing.presentPort.name }}, {{ listing.presentPort.country }}
              <span aria-hidden="true" class="text-brand">→</span>
              <span v-if="destination">{{ destination.name }}, {{ destination.country }}</span>
              <span v-else class="text-muted">Destination open</span>
            </p>
          </div>
        </div>
        <StatusBadge :status="listing.status" />
      </div>

      <dl class="mt-5 grid grid-cols-2 gap-2 text-sm">
        <div class="rounded-xl border border-hairline bg-surface-soft px-3 py-2">
          <dt class="text-[10px] font-medium uppercase tracking-[0.12em] text-muted">
            {{ measure.label }}
          </dt>
          <dd class="mt-0.5 font-semibold text-body">{{ measure.value }}</dd>
        </div>
        <div class="rounded-xl border border-hairline bg-surface-soft px-3 py-2">
          <dt class="text-[10px] font-medium uppercase tracking-[0.12em] text-muted">
            {{ type === 'cargo' ? 'Arrival' : 'Departure' }}
          </dt>
          <dd class="mt-0.5 font-semibold text-body">{{ date }}</dd>
        </div>
      </dl>

      <div class="mt-4 flex flex-wrap items-center justify-between gap-3">
        <ScorePending />
        <span class="text-xs font-semibold text-brand-strong dark:text-brand" aria-hidden="true">
          View details →
        </span>
      </div>
    </BaseCard>
  </RouterLink>
</template>
