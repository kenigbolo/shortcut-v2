import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import type { AxiosResponse } from 'axios'
import { authApi } from '@/api/client'
import LoginView from '@/views/LoginView.vue'
import type { AuthUser } from '@/types/api'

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

function response<T>(data: T): AxiosResponse<T> {
  return { data } as AxiosResponse<T>
}

const authUser: AuthUser = {
  id: 'user-1',
  email: 'ada@example.com',
  username: 'ada',
  role: 'SHIP_OWNER',
  verified: false,
}

async function signIn(target: string): Promise<Router> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'login', component: LoginView },
      { path: '/register', name: 'register', component: { template: '<div />' } },
      { path: '/profile', name: 'profile', component: { template: '<div />' } },
      { path: '/ports', name: 'ports', component: { template: '<div />' } },
    ],
  })

  await router.push(target)
  await router.isReady()

  const wrapper = mount(LoginView, { global: { plugins: [router] } })
  await wrapper.find('#login-email').setValue('ada@example.com')
  await wrapper.find('#login-password').setValue('secret-pass')
  await wrapper.find('form').trigger('submit')
  await flushPromises()

  return router
}

describe('login redirect handling', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(authApi.login).mockResolvedValue(response(authUser))
  })

  it('honours a safe internal redirect', async () => {
    const router = await signIn('/login?redirect=/ports')

    expect(router.currentRoute.value.path).toBe('/ports')
  })

  it('falls back to the profile for an absolute url', async () => {
    const router = await signIn('/login?redirect=https://evil.com')

    expect(router.currentRoute.value.path).toBe('/profile')
    expect(router.currentRoute.value.fullPath).toBe('/profile')
  })

  it('falls back to the profile for a protocol relative url', async () => {
    const router = await signIn('/login?redirect=//evil.com')

    expect(router.currentRoute.value.path).toBe('/profile')
  })

  it('falls back to the profile for a backslash payload', async () => {
    const router = await signIn('/login?redirect=/\\evil.com')

    expect(router.currentRoute.value.path).toBe('/profile')
  })
})
