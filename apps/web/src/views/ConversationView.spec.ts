import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { AxiosResponse } from 'axios'
import { conversationsApi } from '@/api/client'
import ConversationView from '@/views/ConversationView.vue'
import type { ConversationView as Conversation, MessageView } from '@/types/api'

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

function response<T>(data: T): AxiosResponse<T> {
  return { data } as AxiosResponse<T>
}

const conversation: Conversation = {
  id: 'c1',
  dealId: null,
  otherUser: { id: 'u-2', username: 'alice', role: 'CARGO_OWNER' },
  lastMessage: null,
  unreadCount: 0,
  lastMessageAt: null,
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-01T09:00:00.000Z',
}

const messages: MessageView[] = [
  {
    id: 'm1',
    conversationId: 'c1',
    senderId: 'u-2',
    body: 'Hi from alice',
    createdAt: '2026-12-01T10:00:00.000Z',
    readAt: null,
  },
]

async function render() {
  vi.mocked(conversationsApi.messages).mockResolvedValue(response(messages))
  vi.mocked(conversationsApi.list).mockResolvedValue(response([conversation]))
  vi.mocked(conversationsApi.markRead).mockResolvedValue(response({ ok: true, unreadCount: 0 }))

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/inbox', name: 'inbox', component: { template: '<div />' } },
      { path: '/inbox/:id', name: 'conversation', component: ConversationView },
    ],
  })
  await router.push('/inbox/c1')
  await router.isReady()

  const pinia = createPinia()
  setActivePinia(pinia)
  const wrapper = mount(ConversationView, { global: { plugins: [router, pinia] } })
  await flushPromises()
  return { wrapper, router }
}

describe('ConversationView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('renders messages and shows other user name', async () => {
    const { wrapper } = await render()

    expect(conversationsApi.messages).toHaveBeenCalledWith('c1')
    expect(wrapper.text()).toContain('alice')
    expect(wrapper.text()).toContain('Hi from alice')
  })

  it('sends a message via store action', async () => {
    const sent: MessageView = {
      id: 'm2',
      conversationId: 'c1',
      senderId: 'u-1',
      body: 'Hello back',
      createdAt: '2026-12-01T11:00:00.000Z',
      readAt: null,
    }
    vi.mocked(conversationsApi.send).mockResolvedValue(response(sent))
    const { wrapper } = await render()

    const textarea = wrapper.find('textarea')
    expect(textarea.exists()).toBe(true)
    await textarea.setValue('Hello back')

    const sendBtn = wrapper.findAll('button').find((b) => b.text().includes('Send'))
    expect(sendBtn).toBeDefined()
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(conversationsApi.send).toHaveBeenCalledWith('c1', { body: 'Hello back' })
    expect(wrapper.text()).toContain('Hello back')
  })
})
