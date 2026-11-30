import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import { shipsApi } from '@/api/client'
import { useShipStore } from '@/stores/ship'
import type { CreateShipPayload, ListingResponse, Ship, ShipFilters } from '@/types/api'

vi.mock('@/api/client', () => ({
  authApi: { register: vi.fn(), login: vi.fn(), logout: vi.fn() },
  usersApi: { me: vi.fn(), updateProfile: vi.fn(), publicProfile: vi.fn() },
  portsApi: { list: vi.fn() },
  cargosApi: { list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), cancel: vi.fn() },
  shipsApi: {
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    cancel: vi.fn(),
  },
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

const ship: Ship = {
  id: 'ship-1',
  ownerId: 'user-1',
  grossTonne: '5000',
  deadWeight: '8000',
  imo: null,
  type: 'BULK_CARRIER',
  presentPort,
  destinationPort,
  departureDate: '2026-12-10T00:00:00.000Z',
  availableSpace: '6000',
  price: null,
  status: 'OPEN',
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-20T10:00:00.000Z',
  owner: { id: 'user-1', username: 'ada' },
  auction: null,
}

const listing: ListingResponse<Ship> = {
  data: [ship],
  total: 3,
  page: 1,
  limit: 20,
}

const payload: CreateShipPayload = {
  grossTonne: '5000',
  deadWeight: '8000',
  type: 'BULK_CARRIER',
  presentPortId: presentPort.id,
  destinationPortId: destinationPort.id,
  departureDate: ship.departureDate,
  availableSpace: '6000',
}

describe('ship store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
  })

  it('loads a paginated listing and exposes the envelope', async () => {
    vi.mocked(shipsApi.list).mockResolvedValue(response(listing))
    const store = useShipStore()

    const ok = await store.fetchList({ page: 1, limit: 20 })

    expect(ok).toBe(true)
    expect(shipsApi.list).toHaveBeenCalledWith({ page: 1, limit: 20 })
    expect(store.items).toEqual([ship])
    expect(store.items[0]?.ownerId).toBe('user-1')
    expect(store.items[0]?.presentPort.name).toBe('Lisbon')
    expect(store.total).toBe(3)
    expect(store.page).toBe(1)
    expect(store.limit).toBe(20)
    expect(store.loading).toBe(false)
    expect(store.error).toBeNull()
  })

  it('surfaces a listing error and clears stale results', async () => {
    vi.mocked(shipsApi.list).mockRejectedValue(new Error('Service unavailable'))
    const store = useShipStore()
    store.items = [ship]
    store.total = 1

    const ok = await store.fetchList()

    expect(ok).toBe(false)
    expect(store.items).toEqual([])
    expect(store.total).toBe(0)
    expect(store.error).toBe('Service unavailable')
    expect(store.loading).toBe(false)
  })

  it('forwards filters, including owner=me, unchanged to the API', async () => {
    const filters: ShipFilters = {
      presentPort: 'port-1',
      destinationPort: 'port-2',
      type: 'BULK_CARRIER',
      minSpace: '100',
      maxSpace: undefined,
      fromDate: '2026-12-01',
      toDate: undefined,
      status: 'CLOSED',
      owner: 'me',
      page: 3,
      limit: 15,
    }
    vi.mocked(shipsApi.list).mockResolvedValue(
      response({ data: [], total: 0, page: 3, limit: 15 }),
    )
    const store = useShipStore()

    await store.fetchList(filters)

    // The API helper passes these straight to axios `params`: no stringified
    // booleans, no dropped owner filter, no coercion of undefined values.
    expect(shipsApi.list).toHaveBeenCalledWith(filters)
    expect(vi.mocked(shipsApi.list).mock.calls[0]?.[0]?.owner).toBe('me')
    expect(store.items).toEqual([])
    expect(store.error).toBeNull()
  })

  it('treats owner=me without a session as an error with the API message', async () => {
    vi.mocked(shipsApi.list).mockRejectedValue(
      apiError('Authentication is required for owner=me', 401),
    )
    const store = useShipStore()

    const ok = await store.fetchList({ owner: 'me' })

    expect(ok).toBe(false)
    expect(store.error).toBe('Authentication is required for owner=me')
  })

  it('loads a single listing with its owner and ports', async () => {
    vi.mocked(shipsApi.get).mockResolvedValue(response(ship))
    const store = useShipStore()

    const loaded = await store.fetchOne('ship-1')

    expect(shipsApi.get).toHaveBeenCalledWith('ship-1')
    expect(loaded?.id).toBe('ship-1')
    expect(store.current?.ownerId).toBe('user-1')
    expect(store.current?.owner?.username).toBe('ada')
    expect(store.current?.destinationPort?.country).toBe('NL')
    expect(store.loading).toBe(false)
    expect(store.error).toBeNull()
  })

  it('creates a listing and exposes the created record', async () => {
    vi.mocked(shipsApi.create).mockResolvedValue(response(ship))
    const store = useShipStore()

    const created = await store.create(payload)

    expect(shipsApi.create).toHaveBeenCalledWith(payload)
    expect(created?.id).toBe('ship-1')
    expect(store.current).toEqual(ship)
    expect(store.error).toBeNull()
    expect(store.loading).toBe(false)
  })

  it('reports a failed create without a stale current listing', async () => {
    vi.mocked(shipsApi.create).mockRejectedValue(apiError('Port does not exist', 400))
    const store = useShipStore()
    store.current = ship

    const created = await store.create(payload)

    expect(created).toBeNull()
    expect(store.current).toBeNull()
    expect(store.error).toBe('Port does not exist')
    expect(store.loading).toBe(false)
  })

  it('updates a listing with a partial patch', async () => {
    const updated: Ship = { ...ship, availableSpace: '7000', status: 'CLOSED' }
    vi.mocked(shipsApi.update).mockResolvedValue(response(updated))
    const store = useShipStore()

    const saved = await store.update('ship-1', {
      availableSpace: '7000',
      status: 'CLOSED',
    })

    expect(shipsApi.update).toHaveBeenCalledWith('ship-1', {
      availableSpace: '7000',
      status: 'CLOSED',
    })
    expect(saved?.availableSpace).toBe('7000')
    expect(store.current?.status).toBe('CLOSED')
    expect(store.error).toBeNull()
  })

  it('cancels a listing with a soft delete', async () => {
    const cancelled: Ship = { ...ship, status: 'CANCELLED' }
    vi.mocked(shipsApi.cancel).mockResolvedValue(response(cancelled))
    const store = useShipStore()

    const result = await store.cancel('ship-1')

    expect(shipsApi.cancel).toHaveBeenCalledWith('ship-1')
    expect(result?.status).toBe('CANCELLED')
    expect(store.current?.status).toBe('CANCELLED')
    expect(store.error).toBeNull()
  })

  it('clears the current listing without touching the list', () => {
    const store = useShipStore()
    store.current = ship
    store.items = [ship]

    store.clearCurrent()

    expect(store.current).toBeNull()
    expect(store.items).toEqual([ship])
  })
})
