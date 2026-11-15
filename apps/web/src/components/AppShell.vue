<script setup lang="ts">
import { RouterLink } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'

const year = new Date().getFullYear()
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-canvas text-body">
    <a
      href="#main-content"
      class="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-surface focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-body focus:shadow-float"
    >
      Skip to content
    </a>

    <AppHeader />

    <main id="main-content" class="flex-1" tabindex="-1">
      <slot />
    </main>

    <footer class="border-t border-hairline bg-canvas">
      <div
        class="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8"
      >
        <div class="flex items-center gap-2.5">
          <span
            class="flex h-7 w-7 items-center justify-center rounded-xl bg-sea text-brand"
            aria-hidden="true"
          >
            <svg
              class="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M3 14.5c2.2 0 2.2-3 4.5-3s2.3 3 4.5 3 2.2-3 4.5-3 2.3 3 4.5 3" />
            </svg>
          </span>
          <p>Shortcut — short-sea freight, optimized.</p>
        </div>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <RouterLink
            to="/ports"
            class="inline-flex min-h-11 items-center rounded-xl px-2 transition-colors hover:text-body"
          >
            Ports
          </RouterLink>
          <RouterLink
            to="/login"
            class="inline-flex min-h-11 items-center rounded-xl px-2 transition-colors hover:text-body"
          >
            Sign in
          </RouterLink>
          <span class="text-xs">© {{ year }} Shortcut</span>
        </div>
      </div>
    </footer>
  </div>
</template>
