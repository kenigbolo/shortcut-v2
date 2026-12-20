<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useTheme } from '@/composables/useTheme'
import { useAuthStore } from '@/stores/auth'
import { useMessagesStore } from '@/stores/messages'
import { ROLE_LABELS } from '@/types/api'

const auth = useAuthStore()
const messages = useMessagesStore()
const route = useRoute()
const router = useRouter()
const { isDark, toggleTheme } = useTheme()

const mobileOpen = ref(false)
const menuOpen = ref(false)
const userMenu = ref<HTMLElement | null>(null)
const menuButton = ref<HTMLButtonElement | null>(null)

const initials = computed(() => {
  const name = auth.user?.username?.trim() ?? ''
  if (!name) return 'S'
  return name.slice(0, 2).toUpperCase()
})

const roleLabel = computed(() => (auth.user ? ROLE_LABELS[auth.user.role] : ''))
const canPostCargo = computed(() => auth.user?.role === 'CARGO_OWNER')
const canPostShip = computed(() => auth.user?.role === 'SHIP_OWNER')
const inboxUnread = computed(() => messages.totalUnread)

/**
 * True while the session probe has not answered yet. The header stays neutral
 * instead of flashing the signed-out links.
 */
const sessionUnknown = computed(() => auth.sessionUnknown)

const sessionStatusText = computed(() => {
  if (!sessionUnknown.value) return ''
  return auth.loading ? 'Checking your session…' : 'We could not verify your session.'
})

watch(
  () => route.fullPath,
  () => {
    mobileOpen.value = false
    menuOpen.value = false
  },
)

function onDocumentClick(event: MouseEvent): void {
  if (!menuOpen.value) return
  const target = event.target
  if (userMenu.value && target instanceof Node && !userMenu.value.contains(target)) {
    menuOpen.value = false
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  if (menuOpen.value) {
    menuOpen.value = false
    menuButton.value?.focus()
  }
  mobileOpen.value = false
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onKeydown)
})

async function handleLogout(): Promise<void> {
  menuOpen.value = false
  mobileOpen.value = false
  await auth.logout()
  await router.push({ name: 'home' })
}
</script>

<template>
  <header class="sticky top-0 z-40 border-b border-hairline/80 bg-canvas/85 backdrop-blur-xl">
    <div class="mx-auto flex h-18 w-full max-w-6xl items-center gap-4 px-4 sm:px-6 lg:px-8">
      <RouterLink
        to="/"
        class="flex items-center gap-3 rounded-xl py-1 pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
        aria-label="Shortcut home"
      >
        <span
          class="flex h-10 w-10 items-center justify-center rounded-xl bg-sea text-brand shadow-card"
        >
          <svg
            class="h-5 w-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M3 14.5c2.2 0 2.2-3 4.5-3s2.3 3 4.5 3 2.2-3 4.5-3 2.3 3 4.5 3" />
            <path d="M5 18.5c1.7 0 1.7-2 3.5-2s1.8 2 3.5 2 1.7-2 3.5-2 1.8 2 3.5 2" opacity=".55" />
            <path d="M12 9V4m0 0 3 2.2M12 4 9 6.2" />
          </svg>
        </span>
        <span class="flex flex-col leading-none">
          <span class="text-lg font-bold tracking-[-0.03em] text-body">Shortcut</span>
          <span class="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
            Short-sea
          </span>
        </span>
      </RouterLink>

      <nav class="ml-4 hidden items-center gap-1 md:flex" aria-label="Main navigation">
        <RouterLink
          to="/"
          class="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-muted transition-colors hover:text-body"
          active-class="text-body"
        >
          Home
        </RouterLink>
        <RouterLink
          to="/ports"
          class="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-muted transition-colors hover:text-body"
          active-class="text-body"
        >
          Ports
        </RouterLink>
        <RouterLink
          to="/cargos"
          class="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-muted transition-colors hover:text-body"
          active-class="text-body"
        >
          Cargos
        </RouterLink>
        <RouterLink
          to="/ships"
          class="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-muted transition-colors hover:text-body"
          active-class="text-body"
        >
          Ships
        </RouterLink>
        <RouterLink
          v-if="canPostCargo"
          to="/cargos/new"
          class="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-muted transition-colors hover:text-body"
          active-class="text-body"
        >
          Post cargo
        </RouterLink>
        <RouterLink
          v-if="canPostShip"
          to="/ships/new"
          class="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-muted transition-colors hover:text-body"
          active-class="text-body"
        >
          Post capacity
        </RouterLink>
        <RouterLink
          v-if="auth.isAuthenticated"
          to="/my-listings"
          class="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-muted transition-colors hover:text-body"
          active-class="text-body"
        >
          My listings
        </RouterLink>
        <RouterLink
          v-if="auth.isAuthenticated"
          to="/inbox"
          class="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-muted transition-colors hover:text-body"
          active-class="text-body"
        >
          Inbox
          <span
            v-if="inboxUnread > 0"
            class="inline-flex min-w-5 items-center justify-center rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-bold leading-none text-ink"
            :aria-label="`${inboxUnread} unread messages`"
          >
            {{ inboxUnread }}
          </span>
        </RouterLink>
        <RouterLink
          v-if="auth.isAuthenticated"
          to="/profile"
          class="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-muted transition-colors hover:text-body"
          active-class="text-body"
        >
          Profile
        </RouterLink>
      </nav>

      <div class="ml-auto flex items-center gap-2">
        <button
          type="button"
          class="flex h-11 w-11 items-center justify-center rounded-xl text-muted transition-colors hover:bg-surface-soft hover:text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          :aria-label="isDark ? 'Switch to light mode' : 'Switch to dark mode'"
          :title="isDark ? 'Switch to light mode' : 'Switch to dark mode'"
          @click="toggleTheme"
        >
          <svg
            v-if="isDark"
            class="h-5 w-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4" />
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
            <path d="M20.5 14.2A8.4 8.4 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z" />
          </svg>
        </button>

        <template v-if="auth.isAuthenticated">
          <div ref="userMenu" class="relative hidden sm:block">
            <button
              ref="menuButton"
              type="button"
              class="flex min-h-11 items-center gap-2 rounded-xl border border-hairline bg-surface px-2.5 py-1.5 text-sm font-semibold text-body shadow-card transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              :aria-expanded="menuOpen"
              @click="menuOpen = !menuOpen"
            >
              <span
                class="flex h-7 w-7 items-center justify-center rounded-xl bg-brand-soft text-[11px] font-bold text-brand-strong dark:text-brand"
                aria-hidden="true"
              >
                {{ initials }}
              </span>
              <span class="max-w-28 truncate">{{ auth.user?.username }}</span>
              <svg
                class="h-3.5 w-3.5 text-muted transition-transform duration-150"
                :class="menuOpen ? 'rotate-180' : ''"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>

            <Transition name="fade">
              <div
                v-if="menuOpen"
                class="absolute right-0 top-[calc(100%+0.5rem)] w-64 overflow-hidden rounded-card border border-hairline bg-surface p-2 shadow-float"
                role="group"
                aria-label="Account menu"
              >
                <div class="border-b border-hairline px-3 pb-3 pt-2">
                  <p class="truncate text-sm font-semibold text-body">{{ auth.user?.username }}</p>
                  <p class="truncate text-xs text-muted">{{ auth.user?.email }}</p>
                  <span
                    class="mt-2 inline-flex items-center rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand-strong dark:text-brand"
                  >
                    {{ roleLabel }}
                  </span>
                </div>
                <RouterLink
                  to="/profile"
                  class="mt-1 flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-body transition-colors hover:bg-surface-soft"
                  @click="menuOpen = false"
                >
                  Profile settings
                </RouterLink>
                <button
                  type="button"
                  class="flex min-h-11 w-full items-center rounded-xl px-3 text-left text-sm font-medium text-danger transition-colors hover:bg-danger-soft"
                  @click="handleLogout"
                >
                  Sign out
                </button>
              </div>
            </Transition>
          </div>

          <button
            type="button"
            class="flex h-11 w-11 items-center justify-center rounded-xl border border-hairline bg-surface text-body shadow-card transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus md:hidden"
            :aria-expanded="mobileOpen"
            aria-controls="mobile-nav"
            aria-label="Toggle menu"
            @click="mobileOpen = !mobileOpen"
          >
            <svg
              v-if="!mobileOpen"
              class="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
            <svg
              v-else
              class="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </template>

        <template v-else>
          <template v-if="sessionUnknown">
            <span
              class="hidden h-11 w-24 animate-pulse rounded-xl bg-surface-soft sm:block"
              aria-hidden="true"
            />
            <span
              class="hidden h-11 w-28 animate-pulse rounded-xl bg-surface-soft sm:block"
              aria-hidden="true"
            />
            <span class="sr-only">{{ sessionStatusText }}</span>
          </template>
          <template v-else>
            <RouterLink
              to="/login"
              class="hidden min-h-11 items-center rounded-xl px-4 text-sm font-semibold text-body transition-colors hover:bg-surface-soft sm:inline-flex"
            >
              Sign in
            </RouterLink>
            <RouterLink
              to="/register"
              class="hidden min-h-11 items-center rounded-xl bg-brand px-4 text-sm font-semibold text-ink shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:bg-brand-strong sm:inline-flex"
            >
              Get started
            </RouterLink>
          </template>
          <button
            type="button"
            class="flex h-11 w-11 items-center justify-center rounded-xl border border-hairline bg-surface text-body shadow-card transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus md:hidden"
            :aria-expanded="mobileOpen"
            aria-controls="mobile-nav"
            aria-label="Toggle menu"
            @click="mobileOpen = !mobileOpen"
          >
            <svg
              v-if="!mobileOpen"
              class="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
            <svg
              v-else
              class="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </template>
      </div>
    </div>

    <Transition name="fade">
      <div
        v-if="mobileOpen"
        id="mobile-nav"
        class="border-t border-hairline bg-surface px-4 py-4 shadow-card md:hidden"
      >
        <nav class="flex flex-col gap-1" aria-label="Mobile navigation">
          <RouterLink
            to="/"
            class="flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-body transition-colors hover:bg-surface-soft"
          >
            Home
          </RouterLink>
          <RouterLink
            to="/ports"
            class="flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-body transition-colors hover:bg-surface-soft"
          >
            Ports
          </RouterLink>
          <RouterLink
            to="/cargos"
            class="flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-body transition-colors hover:bg-surface-soft"
          >
            Cargos
          </RouterLink>
          <RouterLink
            to="/ships"
            class="flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-body transition-colors hover:bg-surface-soft"
          >
            Ships
          </RouterLink>
          <RouterLink
            v-if="canPostCargo"
            to="/cargos/new"
            class="flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-body transition-colors hover:bg-surface-soft"
          >
            Post cargo
          </RouterLink>
          <RouterLink
            v-if="canPostShip"
            to="/ships/new"
            class="flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-body transition-colors hover:bg-surface-soft"
          >
            Post capacity
          </RouterLink>
          <RouterLink
            v-if="auth.isAuthenticated"
            to="/my-listings"
            class="flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-body transition-colors hover:bg-surface-soft"
          >
            My listings
          </RouterLink>
          <RouterLink
            v-if="auth.isAuthenticated"
            to="/inbox"
            class="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium text-body transition-colors hover:bg-surface-soft"
          >
            Inbox
            <span
              v-if="inboxUnread > 0"
              class="inline-flex min-w-5 items-center justify-center rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-bold leading-none text-ink"
              :aria-label="`${inboxUnread} unread messages`"
            >
              {{ inboxUnread }}
            </span>
          </RouterLink>
          <RouterLink
            v-if="auth.isAuthenticated"
            to="/profile"
            class="flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-body transition-colors hover:bg-surface-soft"
          >
            Profile
          </RouterLink>
        </nav>

        <div class="mt-3 grid gap-2 border-t border-hairline pt-4">
          <template v-if="sessionUnknown">
            <span
              class="h-11 w-full animate-pulse rounded-xl bg-surface-soft"
              aria-hidden="true"
            />
            <span
              class="h-11 w-full animate-pulse rounded-xl bg-surface-soft"
              aria-hidden="true"
            />
            <span class="sr-only">{{ sessionStatusText }}</span>
          </template>
          <template v-else-if="auth.isAuthenticated">
            <div class="flex items-center gap-3 px-3 py-2">
              <span
                class="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-xs font-bold text-brand-strong dark:text-brand"
                aria-hidden="true"
              >
                {{ initials }}
              </span>
              <div class="min-w-0">
                <p class="truncate text-sm font-semibold text-body">{{ auth.user?.username }}</p>
                <p class="truncate text-xs text-muted">{{ roleLabel }}</p>
              </div>
            </div>
            <button
              type="button"
              class="flex min-h-11 items-center rounded-xl px-3 text-left text-sm font-semibold text-danger transition-colors hover:bg-danger-soft"
              @click="handleLogout"
            >
              Sign out
            </button>
          </template>
          <template v-else>
            <RouterLink
              to="/login"
              class="flex min-h-11 items-center justify-center rounded-xl border border-hairline px-4 text-sm font-semibold text-body"
            >
              Sign in
            </RouterLink>
            <RouterLink
              to="/register"
              class="flex min-h-11 items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-ink"
            >
              Get started
            </RouterLink>
          </template>
        </div>
      </div>
    </Transition>
  </header>
</template>
