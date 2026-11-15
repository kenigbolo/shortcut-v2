import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import { useAuthStore } from '@/stores/auth'
import type { Me } from '@/types/api'

vi.mock('@/api/client', () => ({
  authApi: {
    register: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
  },
  usersApi: {
    me: vi.fn(),
    updateProfile: vi.fn(),
  },
  portsApi: {
    list: vi.fn(),
  },
  setUnauthorizedHandler: vi.fn(),
}))

const me: Me = {
  id: 'user-1',
  email: 'ada@example.com',
  username: 'ada',
  role: 'SHIP_OWNER',
  verified: false,
  profile: null,
  cargoProfile: null,
  shipProfile: null,
  brokerProfile: null,
}

async function renderHeader(pinia: Pinia) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/profile', name: 'profile', component: { template: '<div />' } },
    ],
  })
  await router.push('/')
  await router.isReady()
  return mount(AppHeader, { global: { plugins: [router, pinia] } })
}

describe('app header', () => {
  let pinia: Pinia

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    vi.clearAllMocks()
  })

  it('stays neutral while the session is unknown', async () => {
    const auth = useAuthStore(pinia)
    auth.loading = true

    const wrapper = await renderHeader(pinia)

    expect(auth.sessionUnknown).toBe(true)
    // No signed-out links and no account menu while we do not know the state.
    expect(wrapper.find('a[href="/login"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Checking your session')
  })

  it('explains an unverifiable session', async () => {
    const wrapper = await renderHeader(pinia)

    expect(wrapper.find('a[href="/login"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('We could not verify your session')
  })

  it('shows the signed-out links once the session is known', async () => {
    const auth = useAuthStore(pinia)
    auth.sessionChecked = true

    const wrapper = await renderHeader(pinia)

    expect(wrapper.find('a[href="/login"]').exists()).toBe(true)
    expect(wrapper.find('a[href="/register"]').exists()).toBe(true)
  })

  it('shows the account on a public page when a session exists', async () => {
    const auth = useAuthStore(pinia)
    auth.user = me
    auth.sessionChecked = true

    const wrapper = await renderHeader(pinia)

    expect(wrapper.text()).toContain('ada')
    expect(wrapper.find('a[href="/login"]').exists()).toBe(false)
  })

  it('stays neutral inside the mobile drawer while the session is unknown', async () => {
    const auth = useAuthStore(pinia)
    auth.loading = true

    const wrapper = await renderHeader(pinia)
    await wrapper.find('button[aria-label="Toggle menu"]').trigger('click')

    const drawer = wrapper.find('#mobile-nav')
    expect(drawer.exists()).toBe(true)
    expect(drawer.find('a[href="/login"]').exists()).toBe(false)
    expect(drawer.find('a[href="/register"]').exists()).toBe(false)
    expect(drawer.text()).toContain('Checking your session')
  })

  it('labels the account dropdown as a group', async () => {
    const auth = useAuthStore(pinia)
    auth.user = me
    auth.sessionChecked = true

    const wrapper = await renderHeader(pinia)
    await wrapper.find('button[aria-expanded="false"]').trigger('click')

    expect(wrapper.find('[role="group"][aria-label="Account menu"]').exists()).toBe(true)
  })
})
