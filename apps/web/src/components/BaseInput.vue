<script setup lang="ts">
import { computed, ref } from 'vue'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    id?: string
    type?: string
    autocomplete?: string
    placeholder?: string
    disabled?: boolean
    invalid?: boolean
    inputmode?: 'text' | 'email' | 'tel' | 'url' | 'search' | 'numeric' | 'decimal'
    maxlength?: number
  }>(),
  {
    type: 'text',
    disabled: false,
    invalid: false,
  },
)

const model = defineModel<string>({ default: '' })
const showPassword = ref(false)

const resolvedType = computed(() => {
  if (props.type === 'password' && showPassword.value) return 'text'
  return props.type
})

const inputClasses = computed(() => [
  'min-h-12 w-full rounded-xl border bg-surface px-4 py-3 text-base text-body shadow-[inset_0_1px_0_rgb(255_255_255/0.04)]',
  'placeholder:text-muted transition duration-150 ease-out',
  'hover:border-muted/45 focus:outline-none focus:ring-4',
  'disabled:cursor-not-allowed disabled:opacity-60',
  props.type === 'password' ? 'pr-14' : '',
  props.invalid
    ? 'border-danger/65 focus:border-danger focus:ring-danger/15'
    : 'border-hairline focus:border-brand focus:ring-brand/15',
])
</script>

<template>
  <div class="relative">
    <input
      v-bind="$attrs"
      :id="id"
      v-model="model"
      :type="resolvedType"
      :autocomplete="autocomplete"
      :placeholder="placeholder"
      :disabled="disabled"
      :inputmode="inputmode"
      :maxlength="maxlength"
      :aria-invalid="invalid || undefined"
      :class="inputClasses"
    />

    <button
      v-if="type === 'password'"
      type="button"
      class="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-muted transition-colors hover:text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset"
      :aria-label="showPassword ? 'Hide password' : 'Show password'"
      :aria-pressed="showPassword"
      @click="showPassword = !showPassword"
    >
      <svg
        v-if="showPassword"
        class="h-5 w-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M3 3l18 18" />
        <path d="M10.6 10.7a2 2 0 0 0 2.8 2.8" />
        <path d="M9.9 5.1A10.6 10.6 0 0 1 12 5c5.4 0 9 5.4 9 7a12 12 0 0 1-2.1 3.1" />
        <path d="M6.6 6.6C4 8.4 3 10.6 3 12c0 1.6 3.6 7 9 7a10 10 0 0 0 4.3-.9" />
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
        aria-hidden="true"
      >
        <path d="M3 12s3.6-7 9-7 9 7 9 7-3.6 7-9 7-9-7-9-7Z" />
        <circle cx="12" cy="12" r="2.6" />
      </svg>
    </button>
  </div>
</template>
