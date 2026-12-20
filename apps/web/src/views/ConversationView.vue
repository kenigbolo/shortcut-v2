<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import BaseButton from '@/components/BaseButton.vue'
import BaseCard from '@/components/BaseCard.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import Toast from '@/components/Toast.vue'
import { useAuthStore } from '@/stores/auth'
import { useMessagesStore } from '@/stores/messages'
import { ROLE_LABELS } from '@/types/api'

const route = useRoute()
const store = useMessagesStore()
const auth = useAuthStore()

const draft = ref('')
const sending = ref(false)
const localError = ref<string | null>(null)

const conversationId = computed(() => {
  const value = route.params.id
  return Array.isArray(value) ? value[0] ?? '' : value ?? ''
})

const title = computed(() => store.current?.otherUser.username ?? 'Conversation')
const roleLabel = computed(() => {
  const role = store.current?.otherUser.role
  return role ? ROLE_LABELS[role] : ''
})

const canSend = computed(() => draft.value.trim().length > 0 && !sending.value)

function formatDate(value: string): string {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed)
}

function isMine(senderId: string): boolean {
  return senderId === auth.user?.id
}

async function load(): Promise<void> {
  localError.value = null
  const id = conversationId.value
  if (!id) return
  await store.open(id)
}

async function send(): Promise<void> {
  const id = conversationId.value
  const body = draft.value.trim()
  if (!id || !body || sending.value) return
  sending.value = true
  localError.value = null
  const result = await store.sendMessage(id, body)
  sending.value = false
  if (result) {
    draft.value = ''
  } else {
    localError.value = store.error ?? 'Could not send message.'
  }
}

onMounted(() => {
  void load()
})

watch(conversationId, (next, prev) => {
  if (next && next !== prev) void load()
})
</script>

<template>
  <section class="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
    <RouterLink
      :to="{ name: 'inbox' }"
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
      Back to inbox
    </RouterLink>

    <div class="mt-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <p class="text-xs font-semibold uppercase tracking-[0.16em] text-brand-strong dark:text-brand">
          Conversation
        </p>
        <h1 tabindex="-1" class="mt-2 text-3xl font-bold tracking-[-0.03em] text-body sm:text-4xl">
          {{ title }}
        </h1>
        <p v-if="roleLabel" class="mt-1 text-sm text-muted">{{ roleLabel }}</p>
      </div>
      <BaseButton variant="secondary" size="sm" :loading="store.loading" @click="load">
        Refresh
      </BaseButton>
    </div>

    <Transition name="fade">
      <Toast
        v-if="localError || store.error"
        class="mt-6"
        :message="localError ?? store.error ?? ''"
        tone="error"
      />
    </Transition>

    <div v-if="store.loading && store.messages.length === 0" class="mt-8 space-y-4" role="status">
      <p class="sr-only">Loading conversation…</p>
      <BaseCard v-for="n in 3" :key="n" padding="md">
        <SkeletonBlock width="45%" height="0.9rem" />
        <SkeletonBlock class="mt-2" width="70%" height="1rem" />
      </BaseCard>
    </div>

    <div v-else class="mt-8 space-y-4">
      <div
        v-if="store.messages.length === 0"
        class="rounded-card border border-dashed border-hairline px-6 py-10 text-center"
      >
        <p class="text-sm font-semibold text-body">No messages yet.</p>
        <p class="mt-1 text-sm text-muted">Send the first message to start the conversation.</p>
      </div>

      <ul v-else class="space-y-3" aria-label="Messages">
        <li
          v-for="message in store.messages"
          :key="message.id"
          class="flex"
          :class="isMine(message.senderId) ? 'justify-end' : 'justify-start'"
        >
          <div
            class="max-w-[85%] rounded-2xl px-4 py-3 shadow-card sm:max-w-[70%]"
            :class="
              isMine(message.senderId)
                ? 'bg-brand text-ink'
                : 'border border-hairline bg-surface text-body'
            "
          >
            <p class="whitespace-pre-wrap break-words text-sm leading-relaxed">{{ message.body }}</p>
            <p
              class="mt-2 text-[11px]"
              :class="isMine(message.senderId) ? 'text-ink/70' : 'text-muted'"
            >
              {{ formatDate(message.createdAt) }}
            </p>
          </div>
        </li>
      </ul>

      <BaseCard padding="md" class="mt-6">
        <form class="space-y-3" @submit.prevent="send">
          <label class="block text-sm">
            <span class="mb-1 block font-medium text-body">New message</span>
            <textarea
              v-model="draft"
              rows="4"
              maxlength="2000"
              class="w-full rounded-xl border border-hairline bg-surface px-3 py-2 text-sm text-body placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              placeholder="Write a message…"
            />
          </label>
          <div class="flex items-center justify-between gap-3">
            <p class="text-xs text-muted">{{ draft.trim().length }} / 2000</p>
            <BaseButton type="submit" :disabled="!canSend" :loading="sending">
              Send
            </BaseButton>
          </div>
        </form>
      </BaseCard>
    </div>
  </section>
</template>
