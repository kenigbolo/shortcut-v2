import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import { cargosApi } from '@/api/client'
import { useCargoStore } from '@/stores/cargo'
import type { Cargo, CargoFilters, CreateCargoPayload, ListingResponse } from '@/types/api'

vi.mock('@/api/client', () => ({
  authApi: { register: vi.fn(), login: vi.fn(), logout: vi.fn() },
  usersApi: { me: vi.fn(), updateProfile: vi.fn(), publicProfile: vi.fn() },
  portsApi: { list: vi.fn() },
  cargosApi: {
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    cancel: vi.fn(),
  },
  shipsApi: { list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), cancel: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}))

function response<T>(data: T): AxiosResponse<T> {
  return { data } as AxiosResponse<T>
}

function apiError(message: string, status = 400): AxiosError {
  const config = { headers: {} } as InternalAxiosRequestConfig
  return new AxiosError(
    'Request failed',
    AxiosError.ERR_BAD_REQUEST,
    config,
    {},
    { data: { message }, status, statusText: '', headers: {}, config } as AxiosResponse,
  )
}

const presentPort = { id: 'port-1', name: 'Lisbon', country: 'PT' }
const destinationPort = { id: 'port-2', name: 'Rotterdam', country: 'NL' }

const cargo: Cargo = {
  id: 'cargo-1',
  ownerId: 'user-1',
  weight: '120.500',
  volume: null,
  density: null,
  type: 'BULK',
  presentPort,
  destinationPort,
  arrivalDate: '2026-12-10T00:00:00.000Z',
  status: 'OPEN',
  description: null,
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-20T10:00:00.000Z',
  owner: { id: 'user-1', username: 'ada' },
  auction: null,
}

const listing: ListingResponse<Cargo> = {
  data: [cargo],
  total: 5,
  page: 2,
  limit: 10,
}

const payload: CreateCargoPayload = {
  weight: '120.500',
  type: 'BULK',
  presentPortId: presentPort.id,
  destinationPortId: destinationPort.id,
  arrivalDate: cargo.arrivalDate,
}

describe('cargo store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
  })

  it('loads a paginated listing and exposes the envelope', async () => {
    vi.mocked(cargosApi.list).mockResolvedValue(response(listing))
    const store = useCargoStore()

    const ok = await store.fetchList({ page: 2, limit: 10 })

    expect(ok).toBe(true)
    expect(cargosApi.list).toHaveBeenCalledWith({ page: 2, limit: 10 })
    expect(store.items).toEqual([cargo])
    expect(store.items[0]?.ownerId).toBe('user-1')
    expect(store.items[0]?.presentPort.name).toBe('Lisbon')
    expect(store.total).toBe(5)
    expect(store.page).toBe(2)
    expect(store.limit).toBe(10)
    expect(store.loading).toBe(false)
    expect(store.error).toBeNull()
  })

  it('surfaces a listing error and clears stale results', async () => {
    vi.mocked(cargosApi.list).mockRejectedValue(new Error('Service unavailable'))
    const store = useCargoStore()
    store.items = [cargo]
    store.total = 1

    const ok = await store.fetchList()

    expect(ok).toBe(false)
    expect(store.items).toEqual([])
    expect(store.total).toBe(0)
    expect(store.error).toBe('Service unavailable')
    expect(store.loading).toBe(false)
  })

  it('forwards filters, including owner=me, unchanged to the API', async () => {
    const filters: CargoFilters = {
      presentPort: 'port-1',
      destinationPort: 'port-2',
      type: 'BULK',
      minWeight: '10',
      maxWeight: undefined,
      fromDate: '2026-12-01',
      toDate: undefined,
      status: 'CLOSED',
      owner: 'me',
      page: 3,
      limit: 15,
    }
    vi.mocked(cargosApi.list).mockResolvedValue(
      response({ data: [], total: 0, page: 3, limit: 15 }),
    )
    const store = useCargoStore()

    await store.fetchList(filters)

    // The API helper passes these straight to axios `params`: no stringified
    // booleans, no dropped owner filter, no coercion of undefined values.
    expect(cargosApi.list).toHaveBeenCalledWith(filters)
    expect(vi.mocked(cargosApi.list).mock.calls[0]?.[0]?.owner).toBe('me')
    expect(store.items).toEqual([])
    expect(store.error).toBeNull()
  })

  it('treats owner=me without a session as an error with the API message', async () => {
    vi.mocked(cargosApi.list).mockRejectedValue(
      apiError('Authentication is required for owner=me', 401),
    )
    const store = useCargoStore()

    const ok = await store.fetchList({ owner: 'me' })

    expect(ok).toBe(false)
    expect(store.error).toBe('Authentication is required for owner=me')
  })

  it('loads a single listing with its owner and ports', async () => {
    vi.mocked(cargosApi.get).mockResolvedValue(response(cargo))
    const store = useCargoStore()

    const loaded = await store.fetchOne('cargo-1')

    expect(cargosApi.get).toHaveBeenCalledWith('cargo-1')
    expect(loaded?.id).toBe('cargo-1')
    expect(store.current?.ownerId).toBe('user-1')
    expect(store.current?.owner?.username).toBe('ada')
    expect(store.current?.destinationPort.country).toBe('NL')
    expect(store.loading).toBe(false)
    expect(store.error).toBeNull()
  })

  it('creates a listing and exposes the created record', async () => {
    vi.mocked(cargosApi.create).mockResolvedValue(response(cargo))
    const store = useCargoStore()

    const created = await store.create(payload)

    expect(cargosApi.create).toHaveBeenCalledWith(payload)
    expect(created?.id).toBe('cargo-1')
    expect(store.current).toEqual(cargo)
    expect(store.error).toBeNull()
    expect(store.loading).toBe(false)
  })

  it('reports a failed create without a stale current listing', async () => {
    vi.mocked(cargosApi.create).mockRejectedValue(apiError('Port does not exist', 400))
    const store = useCargoStore()
    store.current = cargo

    const created = await store.create(payload)

    expect(created).toBeNull()
    expect(store.current).toBeNull()
    expect(store.error).toBe('Port does not exist')
    expect(store.loading).toBe(false)
  })

  it('updates a listing with a partial patch', async () => {
    const updated: Cargo = { ...cargo, weight: '200.000', status: 'CLOSED' }
    vi.mocked(cargosApi.update).mockResolvedValue(response(updated))
    const store = useCargoStore()

    const saved = await store.update('cargo-1', { weight: '200.000', status: 'CLOSED' })

    expect(cargosApi.update).toHaveBeenCalledWith('cargo-1', {
      weight: '200.000',
      status: 'CLOSED',
    })
    expect(saved?.weight).toBe('200.000')
    expect(store.current?.status).toBe('CLOSED')
    expect(store.error).toBeNull()
  })

  it('cancels a listing with a soft delete', async () => {
    const cancelled: Cargo = { ...cargo, status: 'CANCELLED' }
    vi.mocked(cargosApi.cancel).mockResolvedValue(response(cancelled))
    const store = useCargoStore()

    const result = await store.cancel('cargo-1')

    expect(cargosApi.cancel).toHaveBeenCalledWith('cargo-1')
    expect(result?.status).toBe('CANCELLED')
    expect(store.current?.status).toBe('CANCELLED')
    expect(store.error).toBeNull()
  })

  it('clears the current listing without touching the list', () => {
    const store = useCargoStore()
    store.current = cargo
    store.items = [cargo]

    store.clearCurrent()

    expect(store.current).toBeNull()
    expect(store.items).toEqual([cargo])
  })
})
