<script setup lang="ts">
import { computed } from 'vue'

export interface CompletenessItem {
  label: string
  done: boolean
}

const props = defineProps<{
  items: CompletenessItem[]
  title?: string
}>()

const total = computed(() => props.items.length)
const complete = computed(() => props.items.filter((item) => item.done).length)
const percent = computed(() =>
  total.value === 0 ? 0 : Math.round((complete.value / total.value) * 100),
)
const isComplete = computed(() => total.value > 0 && complete.value === total.value)
const missing = computed(() => props.items.filter((item) => !item.done).map((item) => item.label))

function joinLabels(labels: string[]): string {
  if (labels.length <= 1) return labels[0] ?? ''
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`
}

const summary = computed(() => {
  if (isComplete.value) {
    return 'Everything is in place. Counterparties see a complete profile.'
  }
  if (complete.value === 0) {
    return `Add ${joinLabels(missing.value).toLowerCase()} to get started.`
  }
  return `Add ${joinLabels(missing.value).toLowerCase()} to complete your profile.`
})
</script>

<template>
  <section
    v-if="total > 0"
    :aria-labelledby="title ? 'completeness-title' : undefined"
  >
    <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div>
        <h3 id="completeness-title" class="text-sm font-bold uppercase tracking-[0.12em] text-muted">
          {{ title ?? 'Profile completeness' }}
        </h3>
        <p class="mt-2 text-sm text-muted">{{ summary }}</p>
      </div>
      <p class="flex items-baseline gap-1.5 text-3xl font-bold tracking-[-0.04em] text-body">
        {{ percent }}<span class="text-base font-semibold text-muted">%</span>
      </p>
    </div>

    <div
      class="mt-4 h-2.5 overflow-hidden rounded-full bg-surface-soft ring-1 ring-inset ring-hairline"
      role="progressbar"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="percent"
      :aria-valuetext="`${percent}% complete. ${summary}`"
      aria-labelledby="completeness-title"
    >
      <div
        class="h-full rounded-full bg-gradient-to-r from-sea via-brand-strong to-brand transition-[width] duration-300 ease-out motion-reduce:transition-none"
        :style="{ width: `${percent}%` }"
      />
    </div>

    <ul class="mt-5 flex flex-wrap gap-2">
      <li
        v-for="item in items"
        :key="item.label"
        class="inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-xs font-semibold"
        :class="
          item.done
            ? 'border-success/30 bg-success-soft text-success'
            : 'border-hairline bg-surface-soft text-muted'
        "
      >
        <svg
          v-if="item.done"
          class="h-3.5 w-3.5 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.6"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="m5 13 4 4L19 7" />
        </svg>
        <svg
          v-else
          class="h-3.5 w-3.5 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v4" />
        </svg>
        {{ item.label }}
        <span class="sr-only">{{ item.done ? '(complete)' : '(missing)' }}</span>
      </li>
    </ul>

    <p
      v-if="isComplete"
      class="mt-5 flex items-start gap-2 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-sm font-medium text-success"
    >
      <svg
        class="mt-0.5 h-4 w-4 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
      </svg>
      Complete profile — verified counterparties are more likely to deal directly.
    </p>
  </section>
</template>
