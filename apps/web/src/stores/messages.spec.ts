import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { AxiosResponse } from 'axios'
import { conversationsApi } from '@/api/client'
import { useMessagesStore } from '@/stores/messages'
import type { ConversationView, MessageView } from '@/types/api'

vi.mock('@/api/client', () => ({
  authApi: { register: vi.fn(), login: vi.fn(), logout: vi.fn() },
  usersApi: { me: vi.fn(), updateProfile: vi.fn(), publicProfile: vi.fn() },
  portsApi: { list: vi.fn() },
  cargosApi: { list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), cancel: vi.fn() },
  shipsApi: { list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), cancel: vi.fn() },
  auctionsApi: { get: vi.fn(), eventsUrl: vi.fn() },
  bidsApi: { place: vi.fn(), update: vi.fn(), withdraw: vi.fn(), mine: vi.fn() },
  dealsApi: { list: vi.fn(), get: vi.fn(), reject: vi.fn(), complete: vi.fn(), cancel: vi.fn(), rate: vi.fn() },
  conversationsApi: { list: vi.fn(), create: vi.fn(), messages: vi.fn(), send: vi.fn(), markRead: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}))

function axiosResponse<T>(data: T): AxiosResponse<T> {
  return { data } as AxiosResponse<T>
}

const other = { id: 'u-2', username: 'alice', role: 'CARGO_OWNER' as const }

const conversation: ConversationView = {
  id: 'c1',
  dealId: null,
  otherUser: other,
  lastMessage: { body: 'hello', senderId: 'u-2', createdAt: '2026-12-01T10:00:00.000Z' },
  unreadCount: 2,
  lastMessageAt: '2026-12-01T10:00:00.000Z',
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
}

describe('useMessagesStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('fetchInbox stores conversations and exposes totalUnread', async () => {
    const store = useMessagesStore()
    const second: ConversationView = { ...conversation, id: 'c2', unreadCount: 1 }
    vi.mocked(conversationsApi.list).mockResolvedValueOnce(axiosResponse([conversation, second]))

    await store.fetchInbox()

    expect(conversationsApi.list).toHaveBeenCalledWith()
    expect(store.items).toEqual([conversation, second])
    expect(store.totalUnread).toBe(3)
  })

  it('sendMessage appends returned message and updates conversation lastMessage', async () => {
    const store = useMessagesStore()
    store.items = [{ ...conversation, lastMessage: null, unreadCount: 0 }]
    store.current = { ...conversation, lastMessage: null, unreadCount: 0 }
    store.messages = []
    const sent: MessageView = {
      id: 'm2',
      conversationId: 'c1',
      senderId: 'u-1',
      body: 'hey there',
      createdAt: '2026-12-01T11:00:00.000Z',
      readAt: null,
    }
    vi.mocked(conversationsApi.send).mockResolvedValueOnce(axiosResponse(sent))

    const result = await store.sendMessage('c1', 'hey there')

    expect(conversationsApi.send).toHaveBeenCalledWith('c1', { body: 'hey there' })
    expect(result).toEqual(sent)
    expect(store.messages).toEqual([sent])
    expect(store.items[0]?.lastMessage).toEqual({
      body: 'hey there',
      senderId: 'u-1',
      createdAt: '2026-12-01T11:00:00.000Z',
    })
    expect(store.current?.lastMessage).toEqual({
      body: 'hey there',
      senderId: 'u-1',
      createdAt: '2026-12-01T11:00:00.000Z',
    })
  })

  it('markRead clears unreadCount for current conversation', async () => {
    const store = useMessagesStore()
    store.items = [{ ...conversation, unreadCount: 2 }]
    store.current = { ...conversation, unreadCount: 2 }
    vi.mocked(conversationsApi.markRead).mockResolvedValueOnce(
      axiosResponse({ ok: true, unreadCount: 0 }),
    )

    await store.markRead('c1')

    expect(conversationsApi.markRead).toHaveBeenCalledWith('c1')
    expect(store.items[0]?.unreadCount).toBe(0)
    expect(store.current?.unreadCount).toBe(0)
  })

  it('startOrOpen returns conversation id from API', async () => {
    const store = useMessagesStore()
    vi.mocked(conversationsApi.create).mockResolvedValueOnce(axiosResponse(conversation))

    const id = await store.startOrOpen({ userId: 'u-2', dealId: 'd1' })

    expect(conversationsApi.create).toHaveBeenCalledWith({ userId: 'u-2', dealId: 'd1' })
    expect(id).toBe('c1')
  })
})
