import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, type AxiosResponse } from 'axios'
import { authApi, usersApi } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'
import type { AuthUser, Me } from '@/types/api'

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

function unauthorized(): AxiosError {
  return new AxiosError(
    'Request failed with status code 401',
    AxiosError.ERR_BAD_REQUEST,
    undefined,
    {},
    { data: {}, status: 401, statusText: '', headers: {}, config: undefined as never },
  )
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
  rating: { average: null, count: 0 },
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
    expect(auth.hydrated).toBe(true)
  })

  it('records an error and keeps the session state unknown when fetchMe fails for an unknown reason', async () => {
    vi.mocked(usersApi.me).mockRejectedValue(new Error('Session expired'))
    const auth = useAuthStore()

    const ok = await auth.fetchMe()

    expect(ok).toBe(false)
    expect(auth.user).toBeNull()
    expect(auth.sessionError).toBe('Session expired')
    // A failed form submission must not be confused with a failed probe.
    expect(auth.error).toBeNull()
    // A network failure is not a definitive answer: the next navigation probes again.
    expect(auth.sessionChecked).toBe(false)
  })

  it('marks the session as checked when the API answers with a 401', async () => {
    vi.mocked(usersApi.me).mockRejectedValue(unauthorized())
    const auth = useAuthStore()

    const ok = await auth.fetchMe()

    expect(ok).toBe(false)
    expect(auth.user).toBeNull()
    expect(auth.sessionChecked).toBe(true)
    expect(auth.sessionUnknown).toBe(false)
    expect(auth.sessionError).toBeNull()
  })

  it('clears the profile store when the session is dropped', async () => {
    vi.mocked(usersApi.me).mockResolvedValue(response(me))
    const auth = useAuthStore()
    const profile = useProfileStore()

    await auth.fetchMe()
    expect(profile.me?.id).toBe('user-1')

    auth.clearSession()

    expect(auth.user).toBeNull()
    expect(profile.me).toBeNull()
  })

  it('clears the profile store on logout', async () => {
    vi.mocked(authApi.login).mockResolvedValue(response(authUser))
    vi.mocked(authApi.logout).mockResolvedValue(response({ ok: true }))
    const auth = useAuthStore()
    const profile = useProfileStore()
    profile.me = me

    await auth.login({ email: authUser.email, password: 'secret-pass' })
    expect(profile.me).toBeNull()

    profile.me = me
    await auth.logout()

    expect(profile.me).toBeNull()
  })
})
