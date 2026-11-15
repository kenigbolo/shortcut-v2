<script setup lang="ts">
import { computed } from 'vue'

type Tone = 'success' | 'error' | 'info'

const props = withDefaults(
  defineProps<{
    message?: string
    tone?: Tone
    dismissible?: boolean
  }>(),
  {
    tone: 'info',
    dismissible: false,
  },
)

defineEmits<{ dismiss: [] }>()

const toneClasses: Record<Tone, string> = {
  success: 'border-success/30 bg-success-soft text-success',
  error: 'border-danger/30 bg-danger-soft text-danger',
  info: 'border-brand/30 bg-brand-soft text-brand-strong dark:text-brand',
}

const iconPaths: Record<Tone, string> = {
  success: 'm5 13 4 4L19 7',
  error: 'M12 8v5m0 3.5h.01M12 3l9 16H3l9-16Z',
  info: 'M12 11v5m0-8.5h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
}

const classes = computed(() => [
  'flex items-start gap-3 rounded-xl border px-4 py-3 text-sm font-medium',
  toneClasses[props.tone],
])
</script>

<template>
  <div
    :class="classes"
    :role="tone === 'error' ? 'alert' : 'status'"
    :aria-live="tone === 'error' ? 'assertive' : 'polite'"
  >
    <svg
      class="mt-0.5 h-4 w-4 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.9"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path :d="iconPaths[tone]" />
    </svg>
    <div class="flex-1">
      <slot>{{ message }}</slot>
    </div>
    <button
      v-if="dismissible"
      type="button"
      class="-m-2 flex h-11 w-11 items-center justify-center rounded-lg text-current opacity-70 transition-opacity hover:opacity-100"
      aria-label="Dismiss message"
      @click="$emit('dismiss')"
    >
      <svg
        class="h-4 w-4"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
    </button>
  </div>
</template>
