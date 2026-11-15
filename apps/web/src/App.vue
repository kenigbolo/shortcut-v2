<script setup lang="ts">
import { RouterView, useRoute } from 'vue-router'
import AppShell from '@/components/AppShell.vue'

const route = useRoute()

/**
 * Move the focus to the heading of the new page so keyboard and screen reader
 * users land on the new content instead of the top of the document.
 */
function focusPageHeading(): void {
  const heading = document.querySelector<HTMLElement>('#main-content h1')
  if (!heading) return
  heading.setAttribute('tabindex', '-1')
  heading.focus({ preventScroll: true })
}
</script>

<template>
  <AppShell>
    <RouterView v-slot="{ Component }">
      <Transition name="route" mode="out-in" @after-enter="focusPageHeading">
        <component :is="Component" :key="route.path" />
      </Transition>
    </RouterView>
  </AppShell>
</template>
