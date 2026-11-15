<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { RouterLink, useRouter, type RouteLocationRaw } from 'vue-router'
import BaseButton from '@/components/BaseButton.vue'
import BaseCard from '@/components/BaseCard.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import Toast from '@/components/Toast.vue'
import { useAuthStore } from '@/stores/auth'
import { usePortsStore } from '@/stores/ports'
import { coordinate } from '@/utils/format'

const auth = useAuthStore()
const ports = usePortsStore()
const router = useRouter()

function go(target: RouteLocationRaw): void {
  void router.push(target)
}

const featuredPorts = computed(() => ports.ports.slice(0, 8))
const primaryTarget = computed(() => (auth.isAuthenticated ? { name: 'profile' } : { name: 'register' }))
const primaryLabel = computed(() =>
  auth.isAuthenticated ? 'Open your workspace' : 'Create your free account',
)

const roles = [
  {
    title: 'Cargo owners',
    copy: 'Post cargo once and see which vessels can carry it with the least empty sailing.',
    points: ['Live capacity matches', 'Transparent bids', 'CO₂ per tonne-mile'],
    path: 'M3 7.5 12 3l9 4.5-9 4.5-9-4.5Zm0 0V17l9 4.5 9-4.5V7.5M12 12v9.5',
  },
  {
    title: 'Ship owners',
    copy: 'Fill return legs and price capacity with confidence instead of chasing emails.',
    points: ['Ballast avoided', 'Direct shipper contact', 'Utilization score'],
    path: 'M4 15.5 12 20l8-4.5M6 15V9l6-4 6 4v6M12 5v15',
  },
  {
    title: 'Brokers & forwarders',
    copy: 'Run more deals with a shared market view and an auditable, direct-first workflow.',
    points: ['One market view', 'Faster matching', 'Client-ready data'],
    path: 'M4 7h16M4 12h16M4 17h16M8 4v3m8 3v3m-5 3v3',
  },
]

const steps = [
  {
    number: '01',
    title: 'Describe the movement',
    copy: 'Add cargo or vessel capacity with ports, dates and the commercial terms that matter.',
  },
  {
    number: '02',
    title: 'See the best fit',
    copy: 'Matches surface with utilization, ballast avoided and an emissions estimate — explained in plain language.',
  },
  {
    number: '03',
    title: 'Deal directly',
    copy: 'Bid, agree and move. Owners talk to owners, with a clear record of every step.',
  },
]

onMounted(() => {
  void ports.fetchPorts(8)
})
</script>

<template>
  <div>
    <section class="mesh-hero relative isolate overflow-hidden">
      <div class="pointer-events-none absolute inset-0 grid-lines opacity-70" aria-hidden="true" />
      <div
        class="pointer-events-none absolute -right-24 top-10 h-72 w-72 rounded-full bg-brand/20 blur-3xl"
        aria-hidden="true"
      />

      <div
        class="relative mx-auto grid w-full max-w-6xl items-center gap-14 px-4 pb-20 pt-14 sm:px-6 sm:pt-20 lg:grid-cols-[1.08fr_0.92fr] lg:px-8 lg:pb-28 lg:pt-24"
      >
        <div>
          <span
            class="inline-flex items-center gap-2 rounded-full border border-hairline bg-surface/75 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-muted shadow-card backdrop-blur"
          >
            <span class="relative flex h-2 w-2" aria-hidden="true">
              <span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand opacity-60" />
              <span class="relative inline-flex h-2 w-2 rounded-full bg-brand" />
            </span>
            The decision engine for short-sea freight
          </span>

          <h1
            tabindex="-1"
            class="mt-6 max-w-2xl text-[2.65rem] font-extrabold leading-[1.03] tracking-[-0.04em] text-body sm:text-6xl lg:text-[4.25rem]"
          >
            Short-sea freight,
            <span class="text-gradient">optimized.</span>
          </h1>

          <p class="mt-6 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
            Match cargo to the right ship, fill returning capacity and cut ballast miles — with
            transparent utilization and CO₂ scores on every listing.
          </p>

          <div class="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <BaseButton size="lg" class="w-full sm:w-auto" @click="go(primaryTarget)">
              {{ primaryLabel }}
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
                <path d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            </BaseButton>
            <BaseButton
              variant="secondary"
              size="lg"
              class="w-full sm:w-auto"
              @click="go({ name: 'ports' })"
            >
              Explore the port network
            </BaseButton>
          </div>

          <dl class="mt-10 grid max-w-lg grid-cols-3 gap-4 border-t border-hairline/80 pt-6">
            <div>
              <dt class="text-xs font-medium uppercase tracking-[0.12em] text-muted">Market side</dt>
              <dd class="mt-1 text-xl font-bold tracking-[-0.03em] text-body">3</dd>
            </div>
            <div>
              <dt class="text-xs font-medium uppercase tracking-[0.12em] text-muted">Match signal</dt>
              <dd class="mt-1 text-xl font-bold tracking-[-0.03em] text-body">Instant</dd>
            </div>
            <div>
              <dt class="text-xs font-medium uppercase tracking-[0.12em] text-muted">Emissions</dt>
              <dd class="mt-1 text-xl font-bold tracking-[-0.03em] text-body">Built in</dd>
            </div>
          </dl>
        </div>

        <div class="relative mx-auto w-full max-w-md lg:max-w-none">
          <div
            class="absolute -inset-4 rounded-panel bg-brand/10 blur-2xl"
            aria-hidden="true"
          />
          <BaseCard padding="lg" class="relative overflow-hidden">
            <div class="flex items-start justify-between gap-4">
              <div>
                <p class="text-xs font-semibold uppercase tracking-[0.16em] text-muted">
                  Match preview
                </p>
                <p class="mt-1 text-lg font-bold tracking-[-0.02em] text-body">
                  Leixões → Rotterdam
                </p>
              </div>
              <span
                class="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-[11px] font-semibold text-success"
              >
                <span class="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
                Strong fit
              </span>
            </div>

            <div class="mt-6">
              <div class="flex items-end justify-between">
                <span class="text-sm font-medium text-muted">Deadweight utilization</span>
                <span class="text-2xl font-bold tracking-[-0.04em] text-body">78%</span>
              </div>
              <div
                class="mt-2 h-2.5 overflow-hidden rounded-full bg-canvas-deep"
                role="img"
                aria-label="Illustrative deadweight utilization: 78 percent"
              >
                <div class="h-full w-[78%] rounded-full bg-gradient-to-r from-brand-strong to-brand" />
              </div>
            </div>

            <dl class="mt-6 grid grid-cols-2 gap-3">
              <div class="rounded-xl border border-hairline bg-surface-soft p-3">
                <dt class="text-xs font-medium text-muted">CO₂ intensity</dt>
                <dd class="mt-1 text-lg font-bold tracking-[-0.02em] text-body">8.4</dd>
                <p class="text-[11px] text-muted">kg / tonne-mile</p>
              </div>
              <div class="rounded-xl border border-hairline bg-surface-soft p-3">
                <dt class="text-xs font-medium text-muted">Ballast avoided</dt>
                <dd class="mt-1 text-lg font-bold tracking-[-0.02em] text-body">120 nm</dd>
                <p class="text-[11px] text-muted">return leg</p>
              </div>
            </dl>

            <p class="mt-5 rounded-xl border border-brand/25 bg-brand-soft/70 p-3 text-xs leading-relaxed text-body">
              <span class="font-semibold">Why this match:</span> filling 78% of deadweight avoids
              roughly 120 nautical miles of empty sailing.
            </p>

            <p class="mt-4 flex items-center gap-1.5 text-[11px] text-muted">
              <svg
                class="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 11v5m0-8h.01" />
              </svg>
              Illustrative score. Real scores arrive with the optimizer.
            </p>
          </BaseCard>

          <div
            class="absolute -bottom-6 -left-4 hidden rounded-xl border border-hairline bg-surface px-4 py-3 shadow-float sm:block"
          >
            <p class="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
              Direct dealing
            </p>
            <p class="mt-1 text-sm font-semibold text-body">Owner to owner, by default</p>
          </div>
        </div>
      </div>
    </section>

    <section class="border-y border-hairline bg-surface/60">
      <div class="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div class="max-w-xl">
            <p class="text-xs font-semibold uppercase tracking-[0.16em] text-brand-strong dark:text-brand">
              Ports already on the map
            </p>
            <h2 class="mt-2 text-3xl font-bold tracking-[-0.03em] text-body sm:text-4xl">
              A shared vocabulary for the coast.
            </h2>
            <p class="mt-3 text-sm leading-relaxed text-muted sm:text-base">
              Every listing anchors to the same seeded port network, so a match in Lisbon means the
              same thing to every counterparty.
            </p>
          </div>
          <RouterLink
            :to="{ name: 'ports' }"
            class="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-brand-strong transition-colors hover:text-brand dark:text-brand"
          >
            View all ports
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
              <path d="M5 12h14m-6-6 6 6-6 6" />
            </svg>
          </RouterLink>
        </div>

        <Transition name="fade">
          <div v-if="ports.error" class="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Toast
              class="flex-1"
              :message="ports.error"
              tone="error"
              dismissible
              @dismiss="ports.error = null"
            />
            <BaseButton variant="secondary" size="sm" @click="ports.fetchPorts(8)">
              Retry
            </BaseButton>
          </div>
        </Transition>

        <div class="mt-8 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
          <template v-if="ports.loading && ports.ports.length === 0">
            <BaseCard v-for="n in 8" :key="n" padding="sm" class="min-h-32">
              <SkeletonBlock width="42%" height="0.7rem" />
              <SkeletonBlock class="mt-3" width="78%" height="1rem" />
              <SkeletonBlock class="mt-3" width="55%" height="0.7rem" />
            </BaseCard>
          </template>

          <BaseCard
            v-for="port in featuredPorts"
            v-else
            :key="port.id"
            padding="sm"
            interactive
            class="min-h-32"
          >
            <div class="flex items-start justify-between gap-2">
              <span
                class="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-soft text-brand-strong dark:text-brand"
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
              <span class="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                {{ port.country }}
              </span>
            </div>
            <p class="mt-3 truncate text-sm font-semibold text-body" :title="port.name">
              {{ port.name }}
            </p>
            <p class="mt-1 text-[11px] text-muted">
              {{ coordinate(port.lat, 'N', 'S') }} · {{ coordinate(port.lon, 'E', 'W') }}
            </p>
          </BaseCard>
        </div>

        <div
          v-if="!ports.loading && !ports.error && featuredPorts.length === 0"
          class="mt-8 rounded-card border border-dashed border-hairline px-6 py-10 text-center text-sm text-muted"
        >
          No ports are published yet.
        </div>
      </div>
    </section>

    <section class="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
      <div class="max-w-2xl">
        <p class="text-xs font-semibold uppercase tracking-[0.16em] text-brand-strong dark:text-brand">
          One market, three roles
        </p>
        <h2 class="mt-2 text-3xl font-bold tracking-[-0.03em] text-body sm:text-4xl">
          Built for every side of the dock.
        </h2>
        <p class="mt-3 text-sm leading-relaxed text-muted sm:text-base">
          Cargo owners, ship owners and brokers see the same market — and the same honest numbers.
        </p>
      </div>

      <div class="mt-10 grid gap-4 md:grid-cols-3">
        <BaseCard v-for="role in roles" :key="role.title" padding="lg" interactive>
          <span
            class="flex h-11 w-11 items-center justify-center rounded-xl bg-sea text-brand"
            aria-hidden="true"
          >
            <svg
              class="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path :d="role.path" />
            </svg>
          </span>
          <h3 class="mt-5 text-lg font-bold tracking-[-0.02em] text-body">{{ role.title }}</h3>
          <p class="mt-2 text-sm leading-relaxed text-muted">{{ role.copy }}</p>
          <ul class="mt-4 space-y-2">
            <li
              v-for="point in role.points"
              :key="point"
              class="flex items-center gap-2 text-sm text-body"
            >
              <span class="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" />
              {{ point }}
            </li>
          </ul>
        </BaseCard>
      </div>
    </section>

    <section class="border-t border-hairline bg-surface/60">
      <div class="mx-auto grid w-full max-w-6xl gap-10 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[0.8fr_1.2fr] lg:px-8">
        <div>
          <p class="text-xs font-semibold uppercase tracking-[0.16em] text-brand-strong dark:text-brand">
            How it works
          </p>
          <h2 class="mt-2 text-3xl font-bold tracking-[-0.03em] text-body sm:text-4xl">
            From posting to a direct deal.
          </h2>
          <p class="mt-3 text-sm leading-relaxed text-muted">
            No black-box numbers. Every recommendation explains the fill, the avoided ballast and
            the emissions trade-off behind it.
          </p>
        </div>

        <ol class="grid gap-4 sm:grid-cols-3">
          <li v-for="step in steps" :key="step.number" class="rounded-card border border-hairline bg-surface p-5 shadow-card">
            <span class="text-xs font-bold tracking-[0.14em] text-brand-strong dark:text-brand">
              {{ step.number }}
            </span>
            <h3 class="mt-3 text-base font-bold text-body">{{ step.title }}</h3>
            <p class="mt-2 text-sm leading-relaxed text-muted">{{ step.copy }}</p>
          </li>
        </ol>
      </div>
    </section>

    <section class="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
      <div class="relative overflow-hidden rounded-panel bg-sea px-6 py-12 text-sand shadow-float sm:px-10 sm:py-14">
        <div
          class="pointer-events-none absolute -right-10 -top-16 h-64 w-64 rounded-full bg-brand/20 blur-3xl"
          aria-hidden="true"
        />
        <div class="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div class="max-w-xl">
            <h2 class="text-3xl font-bold tracking-[-0.03em] sm:text-4xl">Fill the empty miles.</h2>
            <p class="mt-3 text-sm leading-relaxed text-sand/75 sm:text-base">
              Join the market where utilization and emissions are part of every conversation — not
              an afterthought.
            </p>
          </div>
          <div class="flex flex-col gap-3 sm:flex-row">
            <BaseButton size="lg" class="w-full sm:w-auto" @click="go(primaryTarget)">
              {{ primaryLabel }}
            </BaseButton>
            <BaseButton
              variant="secondary"
              size="lg"
              class="w-full border-sand/25 bg-transparent text-sand hover:bg-white/10 hover:text-sand sm:w-auto"
              @click="go({ name: 'ports' })"
            >
              Browse ports
            </BaseButton>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
