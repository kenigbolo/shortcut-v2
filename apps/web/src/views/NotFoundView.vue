<script setup lang="ts">
import { useRouter } from 'vue-router'
import BaseButton from '@/components/BaseButton.vue'
import BaseCard from '@/components/BaseCard.vue'

const router = useRouter()
</script>

<template>
  <section class="auth-backdrop relative isolate flex min-h-[calc(100dvh-4.5rem)] items-center justify-center overflow-hidden px-4 py-16">
    <div class="pointer-events-none absolute inset-0 grid-lines opacity-60" aria-hidden="true" />
    <BaseCard padding="lg" class="relative w-full max-w-lg text-center">
      <p class="text-xs font-semibold uppercase tracking-[0.18em] text-brand-strong dark:text-brand">
        404 — Off course
      </p>
      <h1 tabindex="-1" class="mt-3 text-4xl font-extrabold tracking-[-0.04em] text-body">
        This route is not on the chart.
      </h1>
      <p class="mt-4 text-sm leading-relaxed text-muted">
        The page you were looking for may have moved, or the link may be out of date. Head back to
        the market and pick up a valid course.
      </p>
      <div class="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
        <BaseButton size="lg" class="w-full sm:w-auto" @click="router.push({ name: 'home' })">
          Back to home
        </BaseButton>
        <BaseButton
          variant="secondary"
          size="lg"
          class="w-full sm:w-auto"
          @click="router.push({ name: 'ports' })"
        >
          Browse ports
        </BaseButton>
      </div>
    </BaseCard>
  </section>
</template>
