import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { AxiosResponse } from 'axios'
import { cargosApi, shipsApi } from '@/api/client'
import { useMatchStore } from '@/stores/matches'
import type { Cargo, CargoMatch, Ship, ShipMatch } from '@/types/api'

vi.mock('@/api/client', () => ({
  authApi: { register: vi.fn(), login: vi.fn(), logout: vi.fn() },
  usersApi: { me: vi.fn(), updateProfile: vi.fn(), publicProfile: vi.fn() },
  portsApi: { list: vi.fn() },
  cargosApi: {
    list: vi.fn(),
    get: vi.fn(),
    matches: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    cancel: vi.fn(),
  },
  shipsApi: {
    list: vi.fn(),
    get: vi.fn(),
    matches: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    cancel: vi.fn(),
  },
  auctionsApi: { get: vi.fn(), eventsUrl: vi.fn() },
  bidsApi: { place: vi.fn(), update: vi.fn(), withdraw: vi.fn(), mine: vi.fn() },
  dealsApi: { list: vi.fn(), get: vi.fn(), reject: vi.fn(), complete: vi.fn(), cancel: vi.fn(), rate: vi.fn() },
  conversationsApi: { list: vi.fn(), create: vi.fn(), messages: vi.fn(), send: vi.fn(), markRead: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}))

function response<T>(data: T): AxiosResponse<T> {
  return { data } as AxiosResponse<T>
}

const ship: Ship = {
  id: 'ship-1',
  ownerId: 'user-2',
  grossTonne: '25000.000',
  deadWeight: '40000.000',
  imo: 'IMO 1234567',
  type: 'BULK_CARRIER',
  presentPort: { id: 'port-1', name: 'Lisbon', country: 'PT' },
  destinationPort: { id: 'port-2', name: 'Rotterdam', country: 'NL' },
  departureDate: '2026-12-10T00:00:00.000Z',
  availableSpace: '30000.000',
  price: '9500.50',
  status: 'OPEN',
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-21T10:00:00.000Z',
  owner: { id: 'user-2', username: 'bob' },
  auction: null,
}

const cargo: Cargo = {
  id: 'cargo-1',
  ownerId: 'user-1',
  weight: '120.500',
  volume: '40.000',
  density: null,
  type: 'BULK',
  presentPort: { id: 'port-1', name: 'Lisbon', country: 'PT' },
  destinationPort: { id: 'port-2', name: 'Rotterdam', country: 'NL' },
  arrivalDate: '2026-12-10T00:00:00.000Z',
  status: 'OPEN',
  description: null,
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-20T10:00:00.000Z',
  owner: { id: 'user-1', username: 'ada' },
  auction: null,
}

const cargoMatch: CargoMatch = {
  ship,
  score: {
    utilizationPct: 82.5,
    ballastNm: 120.3,
    co2KgPerTonneMile: 12.1,
    suggestedSpeedKnots: 13.5,
    confidence: 0.91,
    explanation: 'Good fit: close ballast and strong utilization.',
    computedAt: '2026-12-20T10:00:00.000Z',
  },
}

const shipMatch: ShipMatch = {
  cargo,
  score: null,
}

describe('match store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
  })

  it('loads cargo matches and stores them', async () => {
    vi.mocked(cargosApi.matches).mockResolvedValue(response([cargoMatch]))
    const store = useMatchStore()

    const ok = await store.fetchCargoMatches('cargo-1')

    expect(ok).toBe(true)
    expect(cargosApi.matches).toHaveBeenCalledWith('cargo-1', false)
    expect(store.cargoMatches).toEqual([cargoMatch])
    expect(store.loading).toBe(false)
    expect(store.error).toBeNull()
  })

  it('passes refresh=true when refreshing cargo matches', async () => {
    vi.mocked(cargosApi.matches).mockResolvedValue(response([cargoMatch]))
    const store = useMatchStore()

    await store.fetchCargoMatches('cargo-1', true)

    expect(cargosApi.matches).toHaveBeenCalledWith('cargo-1', true)
    expect(store.cargoMatches).toEqual([cargoMatch])
  })

  it('surfaces cargo match errors and clears stale matches', async () => {
    vi.mocked(cargosApi.matches).mockRejectedValue(new Error('Network down'))
    const store = useMatchStore()
    store.cargoMatches = [cargoMatch]

    const ok = await store.fetchCargoMatches('cargo-1')

    expect(ok).toBe(false)
    expect(store.cargoMatches).toEqual([])
    expect(store.error).toBe('Network down')
    expect(store.loading).toBe(false)
  })

  it('loads ship matches and stores them', async () => {
    vi.mocked(shipsApi.matches).mockResolvedValue(response([shipMatch]))
    const store = useMatchStore()

    const ok = await store.fetchShipMatches('ship-1')

    expect(ok).toBe(true)
    expect(shipsApi.matches).toHaveBeenCalledWith('ship-1', false)
    expect(store.shipMatches).toEqual([shipMatch])
    expect(store.loading).toBe(false)
    expect(store.error).toBeNull()
  })

  it('passes refresh=true when refreshing ship matches', async () => {
    vi.mocked(shipsApi.matches).mockResolvedValue(response([shipMatch]))
    const store = useMatchStore()

    await store.fetchShipMatches('ship-1', true)

    expect(shipsApi.matches).toHaveBeenCalledWith('ship-1', true)
  })

  it('surfaces ship match errors and clears stale matches', async () => {
    vi.mocked(shipsApi.matches).mockRejectedValue(new Error('Boom'))
    const store = useMatchStore()
    store.shipMatches = [shipMatch]

    const ok = await store.fetchShipMatches('ship-1')

    expect(ok).toBe(false)
    expect(store.shipMatches).toEqual([])
    expect(store.error).toBe('Boom')
  })
})
