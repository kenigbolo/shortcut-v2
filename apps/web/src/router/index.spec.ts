import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { AxiosError, type AxiosResponse } from 'axios'
import { usersApi } from '@/api/client'
import { createAppRouter } from '@/router'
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

const cargoOwner: Me = { ...me, role: 'CARGO_OWNER', username: 'cargo-owner' }

describe('router guards', () => {
  let pinia: Pinia

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    vi.clearAllMocks()
  })

  it('sends an anonymous visitor from a protected route to the login screen', async () => {
    vi.mocked(usersApi.me).mockRejectedValue(unauthorized())
    const router = createAppRouter(pinia, createMemoryHistory())

    await router.push('/profile')

    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.redirect).toBe('/profile')
  })

  it('sends a signed-in user away from the guest-only screens', async () => {
    vi.mocked(usersApi.me).mockResolvedValue(response(me))
    const router = createAppRouter(pinia, createMemoryHistory())

    await router.push('/login')

    expect(router.currentRoute.value.path).toBe('/profile')
    expect(router.currentRoute.value.query.redirect).toBeUndefined()
  })

  it('does not loop between the login screen and the protected routes', async () => {
    vi.mocked(usersApi.me).mockRejectedValue(unauthorized())
    const router = createAppRouter(pinia, createMemoryHistory())

    await router.push('/login')
    expect(router.currentRoute.value.path).toBe('/login')

    await router.push('/profile')
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.redirect).toBe('/profile')

    await router.push('/login')
    expect(router.currentRoute.value.path).toBe('/login')
  })

  it('keeps the public profile route open to anonymous visitors', async () => {
    vi.mocked(usersApi.me).mockRejectedValue(unauthorized())
    const router = createAppRouter(pinia, createMemoryHistory())

    await router.push('/u/user-2')

    expect(router.currentRoute.value.path).toBe('/u/user-2')
    expect(router.currentRoute.value.query.redirect).toBeUndefined()
  })

  it('probes the session on public routes too', async () => {
    vi.mocked(usersApi.me).mockResolvedValue(response(me))
    const router = createAppRouter(pinia, createMemoryHistory())

    await router.push('/ports')
    await flushPromises()

    expect(usersApi.me).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/ports')
    // The header must know about the session on a public page.
    expect(useAuthStore(pinia).isAuthenticated).toBe(true)
    expect(useAuthStore(pinia).sessionChecked).toBe(true)
  })

  it('keeps probing while the session state is unknown', async () => {
    vi.mocked(usersApi.me).mockRejectedValue(new Error('network down'))
    const router = createAppRouter(pinia, createMemoryHistory())

    await router.push('/ports')
    await flushPromises()
    await router.push('/')
    await flushPromises()

    expect(usersApi.me).toHaveBeenCalledTimes(2)
    const auth = useAuthStore(pinia)
    expect(auth.sessionChecked).toBe(false)
    expect(auth.sessionUnknown).toBe(true)
  })

  it('stops probing once the API answered with a 401', async () => {
    vi.mocked(usersApi.me).mockRejectedValue(unauthorized())
    const router = createAppRouter(pinia, createMemoryHistory())

    await router.push('/ports')
    await flushPromises()
    await router.push('/')
    await flushPromises()

    expect(usersApi.me).toHaveBeenCalledTimes(1)
    expect(useAuthStore(pinia).sessionChecked).toBe(true)
    expect(useAuthStore(pinia).sessionUnknown).toBe(false)
  })

  it('shares a single probe between concurrent navigations', async () => {
    vi.mocked(usersApi.me).mockResolvedValue(response(me))
    const router = createAppRouter(pinia, createMemoryHistory())

    await Promise.all([router.push('/ports'), router.push('/')])
    await flushPromises()

    expect(usersApi.me).toHaveBeenCalledTimes(1)
  })

  it('registers marketplace and my-listings routes with expected auth metadata', () => {
    const router = createAppRouter(pinia, createMemoryHistory())
    const byName = (name: string) => router.getRoutes().find((r) => r.name === name)

    expect(byName('cargo-list')?.path).toBe('/cargos')
    expect(byName('cargo-create')?.path).toBe('/cargos/new')
    expect(byName('cargo-detail')?.path).toBe('/cargos/:id')
    expect(byName('cargo-edit')?.path).toBe('/cargos/:id/edit')
    expect(byName('ship-list')?.path).toBe('/ships')
    expect(byName('ship-create')?.path).toBe('/ships/new')
    expect(byName('ship-detail')?.path).toBe('/ships/:id')
    expect(byName('ship-edit')?.path).toBe('/ships/:id/edit')
    expect(byName('my-listings')?.path).toBe('/my-listings')

    expect(byName('cargo-create')?.meta).toMatchObject({
      requiresAuth: true,
      roles: ['CARGO_OWNER'],
    })
    expect(byName('cargo-edit')?.meta).toMatchObject({
      requiresAuth: true,
      roles: ['CARGO_OWNER'],
    })
    expect(byName('ship-create')?.meta).toMatchObject({
      requiresAuth: true,
      roles: ['SHIP_OWNER'],
    })
    expect(byName('ship-edit')?.meta).toMatchObject({
      requiresAuth: true,
      roles: ['SHIP_OWNER'],
    })
    expect(byName('my-listings')?.meta).toMatchObject({ requiresAuth: true })
  })

  it('redirects anonymous users from role-gated routes to login', async () => {
    vi.mocked(usersApi.me).mockRejectedValue(unauthorized())
    const router = createAppRouter(pinia, createMemoryHistory())

    await router.push('/cargos/new')

    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/cargos/new')
  })

  it('redirects ship owners away from cargo-owner routes', async () => {
    vi.mocked(usersApi.me).mockResolvedValue(response(me))
    const router = createAppRouter(pinia, createMemoryHistory())

    await router.push('/cargos/new')

    expect(router.currentRoute.value.name).toBe('ship-list')
  })

  it('redirects cargo owners away from ship-owner routes', async () => {
    vi.mocked(usersApi.me).mockResolvedValue(response(cargoOwner))
    const router = createAppRouter(pinia, createMemoryHistory())

    await router.push('/ships/new')

    expect(router.currentRoute.value.name).toBe('cargo-list')
  })

  it('allows authenticated users onto my listings', async () => {
    vi.mocked(usersApi.me).mockResolvedValue(response(me))
    const router = createAppRouter(pinia, createMemoryHistory())

    await router.push('/my-listings')

    expect(router.currentRoute.value.name).toBe('my-listings')
  })
})
