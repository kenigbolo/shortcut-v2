<script setup lang="ts">
import { computed } from 'vue'
import type { CargoStatus } from '@/types/api'

const props = defineProps<{ status: CargoStatus }>()

/** Sea-green is active, sand means paused, grey is terminal. */
const tones: Record<CargoStatus, string> = {
  OPEN: 'bg-success-soft text-success border-success/25',
  CLOSED: 'bg-sand text-ink border-hairline',
  CANCELLED: 'bg-surface-soft text-muted border-hairline',
}

const classes = computed(() => [
  'inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em]',
  tones[props.status],
])
</script>

<template>
  <span :class="classes">{{ status }}</span>
</template>
