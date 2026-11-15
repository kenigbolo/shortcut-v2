<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    label: string
    fieldId?: string
    error?: string
    hint?: string
    required?: boolean
    optional?: boolean
  }>(),
  {
    required: false,
    optional: false,
  },
)

// The hint is only rendered while there is no error, so its id must not be
// referenced by `aria-describedby` when the hint is hidden.
const hintId = computed(() =>
  props.hint && !props.error && props.fieldId ? `${props.fieldId}-hint` : undefined,
)
const errorId = computed(() => (props.error && props.fieldId ? `${props.fieldId}-error` : undefined))
</script>

<template>
  <div class="space-y-2">
    <div class="flex items-baseline justify-between gap-3">
      <label :for="fieldId" class="text-sm font-medium text-body">
        {{ label }}
        <span v-if="required" class="text-danger" aria-hidden="true">*</span>
        <span v-if="required" class="sr-only"> (required)</span>
      </label>
      <span v-if="optional" class="text-xs text-muted">Optional</span>
    </div>

    <slot :hint-id="hintId" :error-id="errorId" :invalid="Boolean(error)" />

    <p v-if="hint && !error" :id="hintId" class="text-xs leading-relaxed text-muted">
      {{ hint }}
    </p>
    <p v-if="error" :id="errorId" class="text-sm font-medium text-danger" role="alert">
      {{ error }}
    </p>
  </div>
</template>
