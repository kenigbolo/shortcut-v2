<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    padding?: 'none' | 'sm' | 'md' | 'lg'
    interactive?: boolean
  }>(),
  {
    padding: 'md',
    interactive: false,
  },
)

const paddings = {
  none: '',
  sm: 'p-4',
  md: 'p-6',
  lg: 'p-6 sm:p-8',
}

const classes = computed(() => [
  'rounded-card border border-hairline bg-surface shadow-card',
  paddings[props.padding],
  props.interactive
    ? 'transition-transform duration-200 ease-out hover:-translate-y-1 hover:shadow-float'
    : '',
])
</script>

<template>
  <div :class="classes">
    <slot />
  </div>
</template>
