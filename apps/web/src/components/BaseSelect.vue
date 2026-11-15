<script setup lang="ts">
import { computed } from 'vue'
import type { SelectOption } from '@/types/ui'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    id?: string
    options: SelectOption[]
    disabled?: boolean
    invalid?: boolean
    placeholder?: string
  }>(),
  {
    disabled: false,
    invalid: false,
  },
)

const model = defineModel<string>({ default: '' })

const selectClasses = computed(() => [
  'min-h-12 w-full appearance-none rounded-xl border bg-surface px-4 py-3 pr-12 text-base text-body',
  'transition duration-150 ease-out hover:border-muted/45 focus:outline-none focus:ring-4',
  'disabled:cursor-not-allowed disabled:opacity-60',
  props.invalid
    ? 'border-danger/65 focus:border-danger focus:ring-danger/15'
    : 'border-hairline focus:border-brand focus:ring-brand/15',
  model.value === '' ? 'text-muted' : '',
])
</script>

<template>
  <div class="relative">
    <select
      v-bind="$attrs"
      :id="id"
      v-model="model"
      :disabled="disabled"
      :aria-invalid="invalid || undefined"
      :class="selectClasses"
    >
      <option v-if="placeholder" value="" disabled>{{ placeholder }}</option>
      <option v-for="option in options" :key="option.value" :value="option.value">
        {{ option.label }}
      </option>
    </select>
    <svg
      class="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  </div>
</template>
