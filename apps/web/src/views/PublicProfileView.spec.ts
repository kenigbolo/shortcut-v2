import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { AxiosError, type AxiosResponse } from 'axios'
import { conversationsApi, usersApi } from '@/api/client'
import PublicProfileView from '@/views/PublicProfileView.vue'
import type { PublicUser } from '@/types/api'

vi.mock('@/api/client', () => ({
  authApi: {
    register: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
  },
  usersApi: {
    me: vi.fn(),
    updateProfile: vi.fn(),
    publicProfile: vi.fn(),
  },
  portsApi: {
    list: vi.fn(),
  },
  conversationsApi: {
    list: vi.fn(),
    create: vi.fn(),
    messages: vi.fn(),
    send: vi.fn(),
    markRead: vi.fn(),
  },
  setUnauthorizedHandler: vi.fn(),
}))

function response<T>(data: T): AxiosResponse<T> {
  return { data } as AxiosResponse<T>
}

function notFound(): AxiosError {
  return new AxiosError(
    'Request failed with status code 404',
    AxiosError.ERR_BAD_REQUEST,
    undefined,
    {},
    { data: {}, status: 404, statusText: 'Not Found', headers: {}, config: undefined as never },
  )
}

const publicUser: PublicUser = {
  username: 'northsea',
  role: 'SHIP_OWNER',
  verified: true,
  profile: {
    firstName: 'Ingrid',
    lastName: 'Berg',
    country: 'Norway',
    company: 'North Sea Shipping',
    companyName: 'North Sea Shipping AS',
  },
  rating: { average: 4.8, count: 12 },
}

async function render(id = 'user-2') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/profile', name: 'profile', component: { template: '<div />' } },
      { path: '/inbox/:id', name: 'conversation', component: { template: '<div />' } },
      { path: '/u/:id', name: 'public-profile', component: PublicProfileView },
    ],
  })
  await router.push(`/u/${id}`)
  await router.isReady()

  const pinia = createPinia()
  setActivePinia(pinia)
  const wrapper = mount(PublicProfileView, { global: { plugins: [router, pinia] } })
  await flushPromises()
  return { wrapper, router }
}

describe('public profile view', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('renders only the fields counterparties may see', async () => {
    // Even if the API payload accidentally carried private fields, the view
    // must only read the public shape.
    const leaked = {
      ...publicUser,
      email: 'ingrid@example.com',
      profile: {
        ...publicUser.profile,
        phone: '+47 900 00 000',
        companyAddress: 'Secret Street 1',
      },
    } as unknown as PublicUser
    vi.mocked(usersApi.publicProfile).mockResolvedValue(response(leaked))

    const { wrapper } = await render()
    const labels = wrapper.findAll('dt').map((item) => item.text())

    expect(wrapper.text()).toContain('Ingrid Berg')
    expect(wrapper.text()).toContain('@northsea')
    expect(wrapper.text()).toContain('North Sea Shipping AS')
    expect(labels).toEqual([
      'Name',
      'Country',
      'Company',
      'Registered company',
      'Role',
      'Rating',
      'Verification',
    ])
    expect(labels).not.toContain('Phone')
    expect(labels).not.toContain('Registered address')
    expect(wrapper.text()).not.toContain('ingrid@example.com')
    expect(wrapper.text()).not.toContain('+47 900 00 000')
    expect(wrapper.text()).not.toContain('Secret Street 1')
    expect(usersApi.publicProfile).toHaveBeenCalledWith('user-2')
  })

  it('does not expose the registered company of a cargo owner', async () => {
    vi.mocked(usersApi.publicProfile).mockResolvedValue(
      response<PublicUser>({
        username: 'grace',
        role: 'CARGO_OWNER',
        verified: false,
        profile: {
          firstName: 'Grace',
          lastName: 'Hopper',
          country: 'United States',
          company: 'US Navy',
        },
        rating: { average: null, count: 0 },
      }),
    )

    const { wrapper } = await render('user-3')
    const labels = wrapper.findAll('dt').map((item) => item.text())

    expect(labels).not.toContain('Registered company')
    expect(wrapper.text()).toContain('Not yet verified')
  })

  it('labels an administrator instead of leaving the role blank', async () => {
    vi.mocked(usersApi.publicProfile).mockResolvedValue(
      response<PublicUser>({
        username: 'ops',
        role: 'ADMIN',
        verified: true,
        profile: null,
        rating: { average: null, count: 0 },
      }),
    )

    const { wrapper } = await render('admin-1')

    expect(wrapper.text()).toContain('Administrator')
  })

  it('handles a missing profile gracefully', async () => {
    vi.mocked(usersApi.publicProfile).mockRejectedValue(notFound())

    const { wrapper } = await render('missing')

    expect(wrapper.text()).toContain('We could not find that member.')
    expect(wrapper.text()).not.toContain('This profile did not load.')
  })

  it('offers a retry when the profile could not be loaded', async () => {
    vi.mocked(usersApi.publicProfile).mockRejectedValueOnce(new Error('network down'))
    const { wrapper } = await render()

    expect(wrapper.text()).toContain('This profile did not load.')

    vi.mocked(usersApi.publicProfile).mockResolvedValue(response(publicUser))
    const retry = wrapper.findAll('button').find((button) => button.text() === 'Try again')
    expect(retry).toBeDefined()
    await retry!.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Ingrid Berg')
  })

  it('renders aggregate rating when present', async () => {
    vi.mocked(usersApi.publicProfile).mockResolvedValue(
      response<PublicUser>({ ...publicUser, rating: { average: 4.8, count: 12 } }),
    )

    const { wrapper } = await render()

    expect(wrapper.text()).toContain('4.8 / 5')
    expect(wrapper.text()).toContain('12 ratings')
  })

  it('renders no-ratings state when count is 0', async () => {
    vi.mocked(usersApi.publicProfile).mockResolvedValue(
      response<PublicUser>({ ...publicUser, rating: { average: null, count: 0 } }),
    )

    const { wrapper } = await render()

    expect(wrapper.text()).toContain('No ratings yet')
  })
  it('renders no-ratings state when count is 0', async () => {
    vi.mocked(usersApi.publicProfile).mockResolvedValue(
      response<PublicUser>({ ...publicUser, rating: { average: null, count: 0 } }),
    )

    const { wrapper } = await render()

    expect(wrapper.text()).toContain('No ratings yet')
  })

  it('shows a Message button for another signed-in user and opens conversation', async () => {
    vi.mocked(usersApi.publicProfile).mockResolvedValue(response(publicUser))
    vi.mocked(conversationsApi.create).mockResolvedValue(
      response({
        id: 'c1',
        dealId: null,
        otherUser: { id: 'user-2', username: 'northsea', role: 'SHIP_OWNER' },
        lastMessage: null,
        unreadCount: 0,
        lastMessageAt: null,
        createdAt: '2026-12-01T09:00:00.000Z',
        updatedAt: '2026-12-01T09:00:00.000Z',
      }),
    )

    const { wrapper, router } = await render('user-2')
    const { useAuthStore } = await import('@/stores/auth')
    const auth = useAuthStore()
    auth.setUser({
      id: 'user-1',
      email: 'me@example.com',
      username: 'me',
      role: 'CARGO_OWNER',
      verified: true,
      profile: null,
      cargoProfile: null,
      shipProfile: null,
      brokerProfile: null,
      rating: { average: null, count: 0 },
    })
    await flushPromises()

    const btn = wrapper.findAll('button').find((b) => b.text() === 'Message')
    expect(btn).toBeDefined()
    await btn!.trigger('click')
    await flushPromises()

    expect(conversationsApi.create).toHaveBeenCalledWith({ userId: 'user-2' })
    expect(router.currentRoute.value.name).toBe('conversation')
    expect(router.currentRoute.value.params.id).toBe('c1')
  })

  it('does not show Message button when viewing self', async () => {
    vi.mocked(usersApi.publicProfile).mockResolvedValue(response(publicUser))

    const { wrapper } = await render('user-2')
    const { useAuthStore } = await import('@/stores/auth')
    const auth = useAuthStore()
    auth.setUser({
      id: 'user-2',
      email: 'me@example.com',
      username: 'northsea',
      role: 'SHIP_OWNER',
      verified: true,
      profile: null,
      cargoProfile: null,
      shipProfile: null,
      brokerProfile: null,
      rating: { average: null, count: 0 },
    })
    await flushPromises()

    expect(wrapper.findAll('button').some((b) => b.text() === 'Message')).toBe(false)
  })
})