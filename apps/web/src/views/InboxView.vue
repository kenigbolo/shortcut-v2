<script setup lang="ts">
import { onMounted } from 'vue'
import { RouterLink } from 'vue-router'
import BaseCard from '@/components/BaseCard.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import Toast from '@/components/Toast.vue'
import { useMessagesStore } from '@/stores/messages'
import { ROLE_LABELS } from '@/types/api'

const store = useMessagesStore()

function formatDate(value: string | null): string {
  if (!value) return ''
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed)
}

function preview(body: string): string {
  return body.length > 80 ? `${body.slice(0, 80)}…` : body
}

onMounted(() => {
  void store.fetchInbox()
})
</script>

<template>
  <section class="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
    <div class="flex flex-col gap-2">
      <p class="text-xs font-semibold uppercase tracking-[0.16em] text-brand-strong dark:text-brand">
        Messages
      </p>
      <h1 tabindex="-1" class="text-3xl font-bold tracking-[-0.03em] text-body sm:text-4xl">
        Inbox
      </h1>
      <p class="max-w-2xl text-sm leading-relaxed text-muted">
        Conversations with other Shortcut members.
      </p>
    </div>

    <Transition name="fade">
      <Toast v-if="store.error" class="mt-6" :message="store.error" tone="error" />
    </Transition>

    <div v-if="store.loading && store.items.length === 0" class="mt-8 space-y-4" role="status">
      <p class="sr-only">Loading your inbox…</p>
      <BaseCard v-for="n in 3" :key="n" padding="md">
        <SkeletonBlock width="35%" height="0.9rem" />
        <SkeletonBlock class="mt-3" width="70%" height="1rem" />
      </BaseCard>
    </div>

    <div
      v-else-if="!store.loading && store.items.length === 0"
      class="mt-8 rounded-card border border-dashed border-hairline px-6 py-14 text-center"
    >
      <p class="text-base font-semibold text-body">No conversations yet.</p>
      <p class="mt-2 text-sm text-muted">
        Start a conversation from a member profile or a deal.
      </p>
    </div>

    <ul v-else class="mt-8 space-y-3">
      <li v-for="conversation in store.items" :key="conversation.id">
        <RouterLink
          :to="{ name: 'conversation', params: { id: conversation.id } }"
          class="block rounded-card border border-hairline bg-surface p-4 shadow-card transition-all hover:-translate-y-0.5 hover:border-brand/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas sm:p-5"
        >
          <div class="flex items-start justify-between gap-4">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <p class="truncate text-sm font-semibold text-body">
                  {{ conversation.otherUser.username }}
                </p>
                <span class="inline-flex items-center rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-brand-strong dark:text-brand">
                  {{ ROLE_LABELS[conversation.otherUser.role] }}
                </span>
                <span
                  v-if="conversation.unreadCount > 0"
                  class="inline-flex min-w-5 items-center justify-center rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-bold text-ink"
                  :aria-label="`${conversation.unreadCount} unread`"
                >
                  {{ conversation.unreadCount }}
                </span>
              </div>
              <p class="mt-1 truncate text-sm text-muted">
                <span v-if="conversation.lastMessage">{{ preview(conversation.lastMessage.body) }}</span>
                <span v-else>No messages yet.</span>
              </p>
            </div>
            <p class="shrink-0 text-xs text-muted">
              {{ formatDate(conversation.lastMessageAt ?? conversation.updatedAt) }}
            </p>
          </div>
        </RouterLink>
      </li>
    </ul>
  </section>
</template>
