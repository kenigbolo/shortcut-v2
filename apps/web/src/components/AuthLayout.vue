<script setup lang="ts">
import BaseCard from '@/components/BaseCard.vue'

defineProps<{
  eyebrow: string
  title: string
  description: string
}>()

const highlights = [
  'Direct owner-to-owner dealing, without the intermediary chain.',
  'Utilization and CO₂ estimates on every cargo and vessel match.',
  'Transparent reverse auctions with a shared market view.',
]
</script>

<template>
  <section class="auth-backdrop relative isolate overflow-hidden">
    <div
      class="pointer-events-none absolute inset-0 grid-lines opacity-60"
      aria-hidden="true"
    />

    <div
      class="relative mx-auto grid min-h-[calc(100dvh-4.5rem)] w-full max-w-6xl items-center gap-12 px-4 py-12 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:px-8"
    >
      <!--
        The form column comes first in the DOM so the page heading (h1) is
        announced before the supporting marketing heading (h2). The grid
        placement keeps the visual order on wide screens.
      -->
      <div
        class="w-full max-w-md justify-self-center lg:col-start-2 lg:row-start-1 lg:justify-self-end"
      >
        <BaseCard padding="lg" class="backdrop-blur-sm">
          <p class="text-xs font-semibold uppercase tracking-[0.16em] text-brand-strong dark:text-brand">
            {{ eyebrow }}
          </p>
          <h1 tabindex="-1" class="mt-2 text-2xl font-bold tracking-[-0.03em] text-body sm:text-3xl">
            {{ title }}
          </h1>
          <p class="mt-2 text-sm leading-relaxed text-muted">
            {{ description }}
          </p>

          <div class="mt-6">
            <slot />
          </div>
        </BaseCard>

        <p class="mt-6 text-center text-sm text-muted">
          <slot name="footer" />
        </p>
      </div>

      <aside class="hidden lg:col-start-1 lg:row-start-1 lg:block">
        <div class="max-w-md">
          <span
            class="inline-flex items-center gap-2 rounded-full border border-hairline bg-surface/70 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-muted backdrop-blur"
          >
            <span class="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" />
            Decision engine
          </span>
          <h2 class="mt-6 text-4xl font-bold leading-[1.08] tracking-[-0.035em] text-body">
            The shortest path between cargo and capacity.
          </h2>
          <p class="mt-4 text-base leading-relaxed text-muted">
            Shortcut replaces scattered email threads with one shared market view — and puts
            utilization and emissions at the centre of every decision.
          </p>

          <ul class="mt-8 space-y-4">
            <li
              v-for="highlight in highlights"
              :key="highlight"
              class="flex items-start gap-3 text-sm leading-relaxed text-body"
            >
              <span
                class="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-strong dark:text-brand"
                aria-hidden="true"
              >
                <svg
                  class="h-3.5 w-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.4"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path d="m5 13 4 4L19 7" />
                </svg>
              </span>
              {{ highlight }}
            </li>
          </ul>
        </div>
      </aside>
    </div>
  </section>
</template>
