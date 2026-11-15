import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { AxiosResponse } from 'axios'
import { authApi, usersApi } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import type { AuthUser, Me } from '@/types/api'

vi.mock('@/api/client', () => ({
  authApi: {
    register: vi.fn(),
    login: vi.fn(),
    refresh: vi.fn(),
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

const me: Me = {
  ...authUser,
  profile: {
    firstName: 'Ada',
    lastName: 'Lovelace',
    country: 'PT',
    company: 'Analytical Engines',
  },
  cargoProfile: null,
  shipProfile: null,
  brokerProfile: null,
}

describe('auth store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('stores the user after a successful login', async () => {
    vi.mocked(authApi.login).mockResolvedValue(response(authUser))
    const auth = useAuthStore()

    const ok = await auth.login({ email: authUser.email, password: 'secret-pass' })

    expect(ok).toBe(true)
    expect(auth.user).toMatchObject({ id: 'user-1', role: 'SHIP_OWNER' })
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.error).toBeNull()
    expect(auth.loading).toBe(false)
    expect(authApi.login).toHaveBeenCalledWith({ email: authUser.email, password: 'secret-pass' })
  })

  it('sets an error and stays unauthenticated when login fails', async () => {
    vi.mocked(authApi.login).mockRejectedValue(new Error('Invalid credentials'))
    const auth = useAuthStore()

    const ok = await auth.login({ email: authUser.email, password: 'wrong-pass' })

    expect(ok).toBe(false)
    expect(auth.user).toBeNull()
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.error).toBe('Invalid credentials')
    expect(auth.loading).toBe(false)
  })

  it('clears the user on logout even when the API call fails', async () => {
    vi.mocked(authApi.login).mockResolvedValue(response(authUser))
    vi.mocked(authApi.logout).mockRejectedValue(new Error('network down'))
    const auth = useAuthStore()
    await auth.login({ email: authUser.email, password: 'secret-pass' })
    expect(auth.isAuthenticated).toBe(true)

    await auth.logout()

    expect(authApi.logout).toHaveBeenCalledTimes(1)
    expect(auth.user).toBeNull()
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.sessionChecked).toBe(true)
  })

  it('loads the current user with fetchMe', async () => {
    vi.mocked(usersApi.me).mockResolvedValue(response(me))
    const auth = useAuthStore()

    const ok = await auth.fetchMe()

    expect(ok).toBe(true)
    expect(usersApi.me).toHaveBeenCalledTimes(1)
    expect(auth.user?.username).toBe('ada')
    expect(auth.user?.profile?.firstName).toBe('Ada')
    expect(auth.sessionChecked).toBe(true)
  })

  it('records an error and clears the user when fetchMe fails', async () => {
    vi.mocked(usersApi.me).mockRejectedValue(new Error('Session expired'))
    const auth = useAuthStore()

    const ok = await auth.fetchMe()

    expect(ok).toBe(false)
    expect(auth.user).toBeNull()
    expect(auth.error).toBe('Session expired')
    expect(auth.sessionChecked).toBe(true)
  })
})
