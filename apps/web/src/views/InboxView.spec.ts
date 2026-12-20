import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { AxiosResponse } from 'axios'
import { conversationsApi } from '@/api/client'
import InboxView from '@/views/InboxView.vue'
import type { ConversationView } from '@/types/api'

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

const conversation: ConversationView = {
  id: 'c1',
  dealId: null,
  otherUser: { id: 'u-2', username: 'alice', role: 'CARGO_OWNER' },
  lastMessage: { body: 'hello there', senderId: 'u-2', createdAt: '2026-12-01T10:00:00.000Z' },
  unreadCount: 2,
  lastMessageAt: '2026-12-01T10:00:00.000Z',
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
}

async function render(items: ConversationView[] = []) {
  vi.mocked(conversationsApi.list).mockResolvedValue(response(items))
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/inbox', name: 'inbox', component: InboxView },
      { path: '/inbox/:id', name: 'conversation', component: { template: '<div />' } },
    ],
  })
  await router.push('/inbox')
  await router.isReady()
  const pinia = createPinia()
  setActivePinia(pinia)
  const wrapper = mount(InboxView, { global: { plugins: [router, pinia] } })
  await flushPromises()
  return { wrapper, router }
}

describe('InboxView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('renders empty state', async () => {
    const { wrapper } = await render([])

    expect(conversationsApi.list).toHaveBeenCalled()
    expect(wrapper.text()).toContain('No conversations yet')
  })

  it('renders a conversation row with preview, unread badge, and link', async () => {
    const { wrapper } = await render([conversation])

    expect(wrapper.text()).toContain('alice')
    expect(wrapper.text()).toContain('hello there')
    expect(wrapper.text()).toContain('2')

    const link = wrapper.find('a[href="/inbox/c1"]')
    expect(link.exists()).toBe(true)
  })
})
