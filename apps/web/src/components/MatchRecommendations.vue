<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import BaseButton from '@/components/BaseButton.vue'
import BaseCard from '@/components/BaseCard.vue'
import ScorePending from '@/components/ScorePending.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import type { CargoMatch, MatchScoreView, ShipMatch } from '@/types/api'

type MatchItem = CargoMatch | ShipMatch

const props = defineProps<{
  kind: 'cargo' | 'ship'
  items: MatchItem[]
  loading: boolean
  error: string | null
}>()

const emit = defineEmits<{
  refresh: []
}>()

const title = computed(() =>
  props.kind === 'cargo' ? 'Recommended ships' : 'Recommended cargo',
)

const emptyText = computed(() =>
  props.kind === 'cargo'
    ? 'No matching ships found right now. Check back when more capacity is posted.'
    : 'No matching cargo found right now. Check back when more cargo is posted.',
)

function isCargoMatch(item: MatchItem): item is CargoMatch {
  return 'ship' in item
}

function itemId(item: MatchItem): string {
  return isCargoMatch(item) ? item.ship.id : item.cargo.id
}

function itemRoute(item: MatchItem): string {
  return isCargoMatch(item) ? `/ships/${item.ship.id}` : `/cargos/${item.cargo.id}`
}

function itemLabel(item: MatchItem): string {
  if (isCargoMatch(item)) {
    const s = item.ship
    return `${s.presentPort.name} → ${s.destinationPort?.name ?? 'Destination open'}`
  }
  const c = item.cargo
  return `${c.presentPort.name} → ${c.destinationPort.name}`
}

function itemMeta(item: MatchItem): string {
  if (isCargoMatch(item)) {
    const s = item.ship
    const dest = s.destinationPort ? ` to ${s.destinationPort.country}` : ''
    return `${s.presentPort.country}${dest} · ${formatType(s.type)} · ${s.availableSpace} t available`
  }
  const c = item.cargo
  return `${c.presentPort.country} to ${c.destinationPort.country} · ${formatType(c.type)} · ${c.weight} t`
}

function formatType(value: string): string {
  const words = value.toLowerCase().split('_')
  return `${words[0]?.charAt(0).toUpperCase() ?? ''}${words[0]?.slice(1) ?? ''} ${words
    .slice(1)
    .join(' ')}`.trim()
}

function formatNumber(value: number | null, suffix = ''): string {
  if (value === null || Number.isNaN(value)) return '—'
  const rounded = Math.round(value * 10) / 10
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
  return `${text}${suffix}`
}

function scoreRows(score: MatchScoreView): { label: string; value: string }[] {
  return [
    { label: 'Utilization', value: formatNumber(score.utilizationPct, '%') },
    { label: 'Ballast', value: formatNumber(score.ballastNm, ' nm') },
    { label: 'CO₂', value: score.co2KgPerTonneMile === null ? '—' : `${formatNumber(score.co2KgPerTonneMile)} kg/t·nm` },
    { label: 'Suggested speed', value: formatNumber(score.suggestedSpeedKnots, ' kn') },
  ]
}

function confidenceLabel(score: MatchScoreView): string | null {
  if (score.confidence === null) return null
  return `Confidence ${Math.round(score.confidence * 100)}%`
}
</script>

<template>
  <BaseCard padding="lg">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="text-lg font-bold text-body">{{ title }}</h2>
        <p class="mt-1 text-sm text-muted">Ranked by fit. Refresh to recompute scores.</p>
      </div>
      <BaseButton
        variant="secondary"
        size="sm"
        :loading="loading"
        @click="emit('refresh')"
      >
        Refresh
      </BaseButton>
    </div>

    <p v-if="error" class="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
      {{ error }}
    </p>

    <div v-if="loading && items.length === 0" class="mt-5 space-y-3">
      <div v-for="n in 3" :key="n" class="rounded-xl border border-hairline bg-surface-soft p-4">
        <SkeletonBlock width="55%" height="1rem" />
        <SkeletonBlock class="mt-3" width="80%" height="0.75rem" />
      </div>
    </div>

    <div v-else-if="items.length === 0 && !error" class="mt-5 rounded-xl border border-hairline bg-surface-soft px-4 py-6 text-center">
      <p class="text-sm font-semibold text-body">No matches yet</p>
      <p class="mt-1 text-sm text-muted">{{ emptyText }}</p>
    </div>

    <ul v-else class="mt-5 space-y-3">
      <li
        v-for="item in items"
        :key="itemId(item)"
        class="rounded-xl border border-hairline bg-surface-soft p-4"
      >
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <RouterLink
              :to="itemRoute(item)"
              class="text-sm font-semibold text-body underline-offset-2 hover:text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {{ itemLabel(item) }}
            </RouterLink>
            <p class="mt-1 text-xs text-muted">{{ itemMeta(item) }}</p>
          </div>
          <ScorePending v-if="!item.score" />
          <span
            v-else-if="confidenceLabel(item.score)"
            class="inline-flex items-center rounded-full border border-hairline bg-surface px-2.5 py-1 text-[11px] font-medium text-muted"
          >
            {{ confidenceLabel(item.score) }}
          </span>
        </div>

        <div v-if="item.score" class="mt-4">
          <dl class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div
              v-for="row in scoreRows(item.score)"
              :key="row.label"
              class="rounded-lg bg-surface px-3 py-2"
            >
              <dt class="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                {{ row.label }}
              </dt>
              <dd class="mt-1 text-sm font-semibold text-body">{{ row.value }}</dd>
            </div>
          </dl>
          <p v-if="item.score.explanation" class="mt-3 text-xs leading-relaxed text-muted">
            {{ item.score.explanation }}
          </p>
        </div>
        <p v-else class="mt-3 text-xs leading-relaxed text-muted">
          This match has not been scored yet. Try refresh in a moment.
        </p>
      </li>
    </ul>
  </BaseCard>
</template>
