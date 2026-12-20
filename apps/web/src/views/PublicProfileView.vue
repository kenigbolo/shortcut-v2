<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import BaseButton from '@/components/BaseButton.vue'
import BaseCard from '@/components/BaseCard.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import Toast from '@/components/Toast.vue'
import { usersApi } from '@/api/client'
import { isNotFound, toErrorMessage } from '@/api/errors'
import { useAuthStore } from '@/stores/auth'
import { useMessagesStore } from '@/stores/messages'
import { ROLE_LABELS, type PublicUser } from '@/types/api'
import { initialsFrom } from '@/utils/format'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const messagesStore = useMessagesStore()

const user = ref<PublicUser | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)
const notFound = ref(false)
const messagePending = ref(false)

const userId = computed(() => {
  const value = route.params.id
  return Array.isArray(value) ? value[0] ?? '' : value ?? ''
})

const fullName = computed(() => {
  const profile = user.value?.profile
  return [profile?.firstName, profile?.lastName].filter(Boolean).join(' ').trim()
})

const displayName = computed(() => fullName.value || user.value?.username || 'Shortcut member')

const avatar = computed(() =>
  fullName.value
    ? initialsFrom(user.value?.profile?.firstName, user.value?.profile?.lastName)
    : initialsFrom(user.value?.username),
)

const roleLabel = computed(() =>
  user.value ? ROLE_LABELS[user.value.role] : '',
)

const isSelf = computed(() => Boolean(auth.user && userId.value === auth.user.id))

const ratingLabel = computed(() => {
  const rating = user.value?.rating
  if (!rating || rating.count === 0) return 'No ratings yet'
  const noun = rating.count === 1 ? 'rating' : 'ratings'
  return `${rating.average} / 5 · ${rating.count} ${noun}`
})

const publicRows = computed(() => {
  const profile = user.value?.profile
  const rows = [
    { label: 'Name', value: fullName.value },
    { label: 'Country', value: profile?.country ?? '' },
    { label: 'Company', value: profile?.company ?? '' },
  ]
  if (user.value?.role === 'SHIP_OWNER') {
    rows.push({ label: 'Registered company', value: profile?.companyName ?? '' })
  }
  rows.push({ label: 'Role', value: roleLabel.value })
  rows.push({ label: 'Rating', value: ratingLabel.value })
  rows.push({
    label: 'Verification',
    value: user.value?.verified ? 'Verified by Shortcut' : 'Not yet verified',
  })
  return rows
})

async function load(): Promise<void> {
  const id = userId.value
  user.value = null
  error.value = null
  notFound.value = false
  if (!id) {
    notFound.value = true
    return
  }

  loading.value = true
  try {
    const { data } = await usersApi.publicProfile(id)
    user.value = data
  } catch (cause) {
    if (isNotFound(cause)) {
      notFound.value = true
    } else {
      error.value = toErrorMessage(cause, 'Could not load this profile right now.')
    }
  } finally {
    loading.value = false
  }
}

async function messageUser(): Promise<void> {
  if (!userId.value || messagePending.value) return
  messagePending.value = true
  error.value = null
  const id = await messagesStore.startOrOpen({ userId: userId.value })
  messagePending.value = false
  if (id) {
    await router.push({ name: 'conversation', params: { id } })
    return
  }
  error.value = messagesStore.error ?? 'Could not start conversation.'
}

onMounted(() => {
  void load()
})

watch(userId, (next, previous) => {
  if (next !== previous) void load()
})

function valueOrDash(value: string): string {
  return value.trim() ? value : 'Not shared'
}
</script>

<template>
  <section class="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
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
      Back to Shortcut
    </RouterLink>

    <div class="mt-6 flex flex-col gap-3">
      <span
        class="inline-flex w-fit items-center gap-2 rounded-full border border-brand/30 bg-brand-soft px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-strong dark:text-brand"
      >
        <svg
          class="h-3.5 w-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M3 12s3.6-7 9-7 9 7 9 7-3.6 7-9 7-9-7-9-7Z" />
          <circle cx="12" cy="12" r="2.6" />
        </svg>
        Counterparty view
      </span>
      <h1 tabindex="-1" class="text-3xl font-bold tracking-[-0.03em] text-body sm:text-4xl">
        {{ user ? displayName : 'Public profile' }}
      </h1>
      <p class="max-w-2xl text-sm leading-relaxed text-muted">
        This is what other members see before they start a conversation. Contact details and
        registered addresses stay private.
      </p>
    </div>

    <div v-if="loading" class="mt-8 space-y-4">
      <BaseCard padding="lg">
        <div class="flex items-center gap-4">
          <SkeletonBlock width="4.5rem" height="4.5rem" rounded="1rem" />
          <div class="flex-1 space-y-2">
            <SkeletonBlock width="42%" height="1.3rem" />
            <SkeletonBlock width="26%" height="0.85rem" />
          </div>
        </div>
        <div class="mt-6 grid gap-3 sm:grid-cols-2">
          <SkeletonBlock v-for="n in 4" :key="n" height="2.75rem" />
        </div>
      </BaseCard>
    </div>

    <BaseCard v-else-if="notFound" padding="lg" class="mt-8">
      <p class="text-xs font-semibold uppercase tracking-[0.16em] text-brand-strong dark:text-brand">
        Profile unavailable
      </p>
      <h2 class="mt-2 text-xl font-bold text-body">We could not find that member.</h2>
      <p class="mt-1 max-w-xl text-sm leading-relaxed text-muted">
        The link may be out of date, or the member may have left Shortcut. Public profiles are only
        shown while the account is active.
      </p>
      <RouterLink
        :to="{ name: 'home' }"
        class="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-brand px-5 text-sm font-semibold text-ink shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:bg-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
      >
        Back to home
      </RouterLink>
    </BaseCard>

    <BaseCard v-else-if="error" padding="lg" class="mt-8">
      <Toast :message="error" tone="error" />
      <h2 class="mt-5 text-xl font-bold text-body">This profile did not load.</h2>
      <p class="mt-1 text-sm text-muted">Check your connection, then try again.</p>
      <BaseButton class="mt-5" :loading="loading" @click="load">Try again</BaseButton>
    </BaseCard>

    <template v-else-if="user">
      <BaseCard padding="lg" class="mt-8 overflow-hidden">
        <div class="flex flex-col gap-5 sm:flex-row sm:items-center">
          <span
            class="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-sea text-2xl font-bold tracking-[-0.04em] text-brand shadow-card"
            aria-hidden="true"
          >
            {{ avatar }}
          </span>

          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="truncate text-2xl font-bold tracking-[-0.03em] text-body">
                {{ displayName }}
              </h2>
              <span
                v-if="user.verified"
                class="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-[11px] font-semibold text-success"
              >
                <svg
                  class="h-3 w-3"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.4"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="m5 13 4 4L19 7" />
                </svg>
                Verified
              </span>
              <span
                v-else
                class="inline-flex items-center rounded-full border border-hairline bg-surface-soft px-2.5 py-1 text-[11px] font-semibold text-muted"
              >
                Not yet verified
              </span>
            </div>
            <p class="mt-1 truncate text-sm text-muted">@{{ user.username }}</p>
            <span
              class="mt-3 inline-flex items-center rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-strong dark:text-brand"
            >
              {{ roleLabel }}
            </span>
          </div>
        </div>

        <dl class="mt-6 divide-y divide-hairline border-t border-hairline">
          <div
            v-for="row in publicRows"
            :key="row.label"
            class="flex items-start justify-between gap-4 py-3.5"
          >
            <dt class="text-sm text-muted">{{ row.label }}</dt>
            <dd class="max-w-[62%] text-right text-sm font-medium text-body">
              {{ valueOrDash(row.value) }}
            </dd>
          </div>
        </dl>

        <p class="mt-5 rounded-xl border border-hairline bg-surface-soft p-4 text-xs leading-relaxed text-muted">
          Email, phone number and registered address are never shown here. Members choose what to
          share once a conversation begins.
        </p>

        <div
          v-if="isSelf"
          class="mt-4 flex flex-col gap-3 rounded-xl border border-brand/30 bg-brand-soft/60 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <p class="text-sm font-medium text-body">This is your own public profile.</p>
          <RouterLink
            :to="{ name: 'profile' }"
            class="inline-flex min-h-11 items-center justify-center rounded-xl border border-hairline bg-surface px-4 text-sm font-semibold text-body shadow-card transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            Edit your profile
          </RouterLink>
        </div>

        <div v-else-if="auth.isAuthenticated" class="mt-4 flex flex-wrap gap-3">
          <BaseButton variant="primary" :loading="messagePending" @click="messageUser">
            Message
          </BaseButton>
        </div>
      </BaseCard>
    </template>
  </section>
</template>
