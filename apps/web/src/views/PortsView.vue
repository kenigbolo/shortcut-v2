<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import BaseButton from '@/components/BaseButton.vue'
import BaseCard from '@/components/BaseCard.vue'
import BaseInput from '@/components/BaseInput.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import Toast from '@/components/Toast.vue'
import { usePortsStore } from '@/stores/ports'
import { coordinate } from '@/utils/format'

const ports = usePortsStore()
const query = ref('')

const filteredPorts = computed(() => {
  const term = query.value.trim().toLowerCase()
  if (!term) return ports.ports
  return ports.ports.filter(
    (port) =>
      port.name.toLowerCase().includes(term) ||
      port.country.toLowerCase().includes(term),
  )
})

const resultLabel = computed(() => {
  const count = filteredPorts.value.length
  const noun = count === 1 ? 'port' : 'ports'
  return query.value.trim() ? `${count} ${noun} matching “${query.value.trim()}”` : `${count} ${noun} in the network`
})

onMounted(() => {
  void ports.fetchPorts(100)
})
</script>

<template>
  <div>
    <section class="mesh-hero relative isolate overflow-hidden border-b border-hairline">
      <div class="pointer-events-none absolute inset-0 grid-lines opacity-60" aria-hidden="true" />
      <div class="relative mx-auto w-full max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
        <RouterLink
          :to="{ name: 'home' }"
          class="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted transition-colors hover:text-body"
        >
          <svg
            class="h-4 w-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M19 12H5m6 6-6-6 6-6" />
          </svg>
          Back to home
        </RouterLink>

        <div class="mt-6 grid gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-end">
          <div>
            <p class="text-xs font-semibold uppercase tracking-[0.16em] text-brand-strong dark:text-brand">
              Controlled vocabulary
            </p>
            <h1 tabindex="-1" class="mt-2 text-4xl font-extrabold tracking-[-0.04em] text-body sm:text-5xl">
              The port network.
            </h1>
            <p class="mt-4 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
              Short-sea ports have one canonical name, country and position. Listings and matches
              all point back to this shared list, so route data stays consistent.
            </p>
          </div>

          <div>
            <label for="port-search" class="text-sm font-medium text-body">Search ports</label>
            <div class="mt-2">
              <BaseInput
                id="port-search"
                v-model="query"
                type="search"
                inputmode="search"
                autocomplete="off"
                placeholder="Try “Lisbon”, “NL” or “Rotterdam”"
              />
            </div>
            <p class="mt-2 text-xs text-muted" aria-live="polite">{{ resultLabel }}</p>
          </div>
        </div>
      </div>
    </section>

    <section class="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <Transition name="fade">
        <div v-if="ports.error" class="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <Toast
            class="flex-1"
            :message="ports.error"
            tone="error"
            dismissible
            @dismiss="ports.error = null"
          />
          <BaseButton variant="secondary" size="sm" @click="ports.fetchPorts(100)">
            Retry
          </BaseButton>
        </div>
      </Transition>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        <template v-if="ports.loading && ports.ports.length === 0">
          <BaseCard v-for="n in 12" :key="n" padding="md">
            <SkeletonBlock width="38%" height="0.7rem" />
            <SkeletonBlock class="mt-4" width="72%" height="1.15rem" />
            <SkeletonBlock class="mt-4" width="54%" height="0.75rem" />
          </BaseCard>
        </template>

        <BaseCard v-for="port in filteredPorts" v-else :key="port.id" padding="md" interactive>
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                {{ port.country }}
              </p>
              <h2 class="mt-1 truncate text-lg font-bold tracking-[-0.02em] text-body" :title="port.name">
                {{ port.name }}
              </h2>
            </div>
            <span
              class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-strong dark:text-brand"
              aria-hidden="true"
            >
              <svg
                class="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.9"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M12 3v14m0 0 4-4m-4 4-4-4M4 17c2 1.5 4 2 8 2s6-.5 8-2" />
                <circle cx="12" cy="7" r="2" />
              </svg>
            </span>
          </div>

          <dl class="mt-5 grid grid-cols-2 gap-2 text-sm">
            <div class="rounded-xl border border-hairline bg-surface-soft px-3 py-2">
              <dt class="text-[10px] font-medium uppercase tracking-[0.12em] text-muted">Latitude</dt>
              <dd class="mt-0.5 font-semibold text-body">{{ coordinate(port.lat, 'N', 'S') }}</dd>
            </div>
            <div class="rounded-xl border border-hairline bg-surface-soft px-3 py-2">
              <dt class="text-[10px] font-medium uppercase tracking-[0.12em] text-muted">Longitude</dt>
              <dd class="mt-0.5 font-semibold text-body">{{ coordinate(port.lon, 'E', 'W') }}</dd>
            </div>
          </dl>
        </BaseCard>
      </div>

      <div
        v-if="!ports.loading && !ports.error && filteredPorts.length === 0"
        class="rounded-card border border-dashed border-hairline px-6 py-14 text-center"
      >
        <p class="text-base font-semibold text-body">No ports match “{{ query.trim() }}”.</p>
        <p class="mt-2 text-sm text-muted">Try a shorter name, a country code, or clear the search.</p>
        <BaseButton variant="secondary" class="mt-5" @click="query = ''">Clear search</BaseButton>
      </div>

      <div
        v-if="!ports.loading && !ports.error && ports.ports.length > 0 && filteredPorts.length > 0"
        class="mt-8 text-center text-xs text-muted"
      >
        Port coordinates are provided for route and distance calculations. Contact an admin to
        correct a port entry.
      </div>
    </section>
  </div>
</template>
