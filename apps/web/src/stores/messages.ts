import { defineStore } from 'pinia'
import { conversationsApi } from '@/api/client'
import { toErrorMessage } from '@/api/errors'
import type { ConversationView, CreateConversationPayload, MessageView } from '@/types/api'

interface MessagesState {
  items: ConversationView[]
  current: ConversationView | null
  messages: MessageView[]
  loading: boolean
  error: string | null
}

function replaceConversation(items: ConversationView[], conversation: ConversationView): ConversationView[] {
  const found = items.some((item) => item.id === conversation.id)
  if (!found) return [conversation, ...items]
  return items.map((item) => (item.id === conversation.id ? conversation : item))
}

function withLastMessage(conversation: ConversationView, message: MessageView): ConversationView {
  return {
    ...conversation,
    lastMessage: {
      body: message.body,
      senderId: message.senderId,
      createdAt: message.createdAt,
    },
    lastMessageAt: message.createdAt,
    updatedAt: message.createdAt,
  }
}

export const useMessagesStore = defineStore('messages', {
  state: (): MessagesState => ({
    items: [],
    current: null,
    messages: [],
    loading: false,
    error: null,
  }),

  getters: {
    totalUnread: (state): number => state.items.reduce((sum, item) => sum + item.unreadCount, 0),
  },

  actions: {
    async fetchInbox(): Promise<boolean> {
      this.loading = true
      this.error = null
      try {
        const { data } = await conversationsApi.list()
        this.items = data
        return true
      } catch (error) {
        this.items = []
        this.error = toErrorMessage(error, 'Could not load your inbox.')
        return false
      } finally {
        this.loading = false
      }
    },

    async open(id: string): Promise<boolean> {
      this.loading = true
      this.error = null
      const existing = this.items.find((item) => item.id === id) ?? null
      if (existing) this.current = existing
      try {
        const { data } = await conversationsApi.messages(id)
        this.messages = data
        if (!this.current || this.current.id !== id) {
          try {
            const inbox = await conversationsApi.list()
            this.items = inbox.data
          } catch {
            // messages already loaded
          }
        }
        const latest = this.items.find((item) => item.id === id) ?? this.current
        if (latest && latest.id === id) this.current = latest
        await this.markRead(id)
        return true
      } catch (error) {
        this.messages = []
        this.error = toErrorMessage(error, 'Could not load this conversation.')
        return false
      } finally {
        this.loading = false
      }
    },

    async startOrOpen(payload: CreateConversationPayload): Promise<string | null> {
      this.loading = true
      this.error = null
      try {
        const { data } = await conversationsApi.create(payload)
        this.items = replaceConversation(this.items, data)
        this.current = data
        return data.id
      } catch (error) {
        this.error = toErrorMessage(error, 'Could not start conversation.')
        return null
      } finally {
        this.loading = false
      }
    },

    async sendMessage(id: string, body: string): Promise<MessageView | null> {
      this.loading = true
      this.error = null
      try {
        const { data } = await conversationsApi.send(id, { body })
        this.messages = [...this.messages, data]
        if (this.current?.id === id) {
          this.current = withLastMessage(this.current, data)
        }
        const item = this.items.find((c) => c.id === id)
        if (item) {
          this.items = replaceConversation(this.items, withLastMessage(item, data))
        }
        return data
      } catch (error) {
        this.error = toErrorMessage(error, 'Could not send message.')
        return null
      } finally {
        this.loading = false
      }
    },

    async markRead(id: string): Promise<void> {
      try {
        await conversationsApi.markRead(id)
      } catch {
        // Best-effort: keep conversation readable even if read receipt fails.
        return
      }
      if (this.current?.id === id) {
        this.current = { ...this.current, unreadCount: 0 }
      }
      this.items = this.items.map((item) =>
        item.id === id ? { ...item, unreadCount: 0 } : item,
      )
    },
  },
})
