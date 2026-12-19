import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import type { AxiosResponse } from 'axios'
import { usersApi } from '@/api/client'
import { createAppRouter } from '@/router'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'
import { createUnauthorizedHandler } from '@/stores/session'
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

function response<T>(data: T): AxiosResponse<T> {
  return { data } as AxiosResponse<T>
}

const me: Me = {
  id: 'user-1',
  email: 'ada@example.com',
  username: 'ada',
  role: 'SHIP_OWNER',
  verified: false,
  profile: { firstName: 'Ada', lastName: 'Lovelace' },
  cargoProfile: null,
  shipProfile: null,
  brokerProfile: null,
  rating: { average: null, count: 0 },
}

describe('unauthorized handler', () => {
  let pinia: Pinia

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    vi.clearAllMocks()
  })

  it('clears the user-scoped stores and redirects to the login screen', async () => {
    vi.mocked(usersApi.me).mockResolvedValue(response(me))
    const router = createAppRouter(pinia, createMemoryHistory())
    await router.push('/profile')

    const auth = useAuthStore(pinia)
    const profile = useProfileStore(pinia)
    expect(auth.isAuthenticated).toBe(true)
    expect(profile.me?.id).toBe('user-1')

    const navigation = new Promise<void>((resolve) => {
      router.afterEach(() => resolve())
    })

    createUnauthorizedHandler(pinia, router)()
    await navigation

    expect(auth.user).toBeNull()
    expect(auth.isAuthenticated).toBe(false)
    expect(profile.me).toBeNull()
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.redirect).toBe('/profile')
  })

  it('does not redirect when the visitor is already on the login screen', async () => {
    vi.mocked(usersApi.me).mockRejectedValue(new Error('network down'))
    const router = createAppRouter(pinia, createMemoryHistory())
    await router.push('/login')

    createUnauthorizedHandler(pinia, router)()
    await new Promise((resolve) => setTimeout(resolve, 10))

    expect(router.currentRoute.value.path).toBe('/login')
  })
})
