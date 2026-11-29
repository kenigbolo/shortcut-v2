<script setup lang="ts">
const TOOLTIP = 'Optimizer scores will appear here.'
</script>

<template>
  <span
    class="inline-flex items-center rounded-full border border-hairline bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-muted"
    role="note"
    :title="TOOLTIP"
    :aria-label="`Score pending. ${TOOLTIP}`"
  >
    Score pending
  </span>
</template>
