import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { AxiosResponse } from 'axios'
import { dealsApi } from '@/api/client'
import { useDealStore } from '@/stores/deal'
import type { DealView } from '@/types/api'

vi.mock('@/api/client', () => ({
  authApi: { register: vi.fn(), login: vi.fn(), logout: vi.fn() },
  usersApi: { me: vi.fn(), updateProfile: vi.fn(), publicProfile: vi.fn() },
  portsApi: { list: vi.fn() },
  cargosApi: { list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), cancel: vi.fn() },
  shipsApi: { list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), cancel: vi.fn() },
  auctionsApi: { get: vi.fn(), eventsUrl: vi.fn() },
  bidsApi: { place: vi.fn(), update: vi.fn(), withdraw: vi.fn(), mine: vi.fn() },
  dealsApi: { list: vi.fn(), get: vi.fn(), reject: vi.fn(), complete: vi.fn(), cancel: vi.fn(), rate: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}))

const deal: DealView = {
  id: 'd1',
  auctionId: 'a1',
  cargoId: 'cargo-1',
  shipId: null,
  buyerId: 'u-ship',
  sellerId: 'u-cargo',
  price: '12400.00',
  status: 'PROPOSED',
  rejectReason: null,
  acceptBy: '2026-12-01T00:00:00.000Z',
  completedAt: null,
  createdAt: '2026-11-29T10:00:00.000Z',
  updatedAt: '2026-11-29T10:00:00.000Z',
  listing: { id: 'cargo-1', kind: 'cargo', from: 'Lisbon', to: 'Rotterdam', date: '2026-12-10T00:00:00.000Z' },
  myRating: null,
  canRate: false,
}

function axiosResponse<T>(data: T): AxiosResponse<T> {
  return { data } as AxiosResponse<T>
}

describe('useDealStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('fetchList loads deals and clears on failure', async () => {
    const store = useDealStore()
    vi.mocked(dealsApi.list).mockResolvedValueOnce(axiosResponse([deal]))
    await store.fetchList()
    expect(dealsApi.list).toHaveBeenCalledWith()
    expect(store.items).toEqual([deal])

    vi.mocked(dealsApi.list).mockRejectedValueOnce(new Error('nope'))
    await store.fetchList()
    expect(store.items).toEqual([])
    expect(store.error).toBe('nope')
  })

  it('fetchOne loads a single deal and clears current on failure', async () => {
    const store = useDealStore()
    vi.mocked(dealsApi.get).mockResolvedValueOnce(axiosResponse(deal))
    await store.fetchOne('d1')
    expect(dealsApi.get).toHaveBeenCalledWith('d1')
    expect(store.current).toEqual(deal)

    vi.mocked(dealsApi.get).mockRejectedValueOnce(new Error('nope'))
    await store.fetchOne('d1')
    expect(store.current).toBeNull()
  })

  it('reject sends the reason and replaces the item', async () => {
    const store = useDealStore()
    store.items = [deal]
    const rejected: DealView = { ...deal, status: 'CANCELLED', rejectReason: 'Wrong vessel' }
    vi.mocked(dealsApi.reject).mockResolvedValueOnce(axiosResponse(rejected))

    await store.reject('d1', 'Wrong vessel')

    expect(dealsApi.reject).toHaveBeenCalledWith('d1', 'Wrong vessel')
    expect(store.items).toEqual([rejected])
  })

  it('complete sends no body and replaces the item', async () => {
    const store = useDealStore()
    store.items = [deal]
    const completed: DealView = { ...deal, status: 'COMPLETED', completedAt: '2026-12-02T00:00:00.000Z' }
    vi.mocked(dealsApi.complete).mockResolvedValueOnce(axiosResponse(completed))

    await store.complete('d1')

    expect(dealsApi.complete).toHaveBeenCalledWith('d1')
    expect(vi.mocked(dealsApi.complete).mock.calls[0]).toEqual(['d1'])
    expect(store.items).toEqual([completed])
  })

  it('cancel sends the reason and replaces the item', async () => {
    const store = useDealStore()
    store.items = [deal]
    const cancelled: DealView = { ...deal, status: 'CANCELLED', rejectReason: 'no longer needed' }
    vi.mocked(dealsApi.cancel).mockResolvedValueOnce(axiosResponse(cancelled))

    await store.cancel('d1', 'no longer needed')

    expect(dealsApi.cancel).toHaveBeenCalledWith('d1', 'no longer needed')
    expect(store.items).toEqual([cancelled])
  })

  it('leaves items unchanged when a mutation is rejected', async () => {
    const store = useDealStore()
    store.items = [deal]
    vi.mocked(dealsApi.reject).mockRejectedValueOnce(new Error('Only the seller can reject'))

    const result = await store.reject('d1', 'Wrong vessel')

    expect(result).toBeNull()
    expect(store.items).toEqual([deal])
  })

  it('rate() posts a rating and replaces the deal in state', async () => {
    const store = useDealStore()
    store.items = [{ ...deal, status: 'COMPLETED', canRate: true }]
    store.current = { ...deal, status: 'COMPLETED', canRate: true }
    const rated: DealView = {
      ...deal,
      status: 'COMPLETED',
      canRate: false,
      myRating: { id: 'r1', score: 5, comment: 'ok', createdAt: '2026-12-02T00:00:00.000Z' },
    }
    vi.mocked(dealsApi.rate).mockResolvedValueOnce(axiosResponse(rated))

    const result = await store.rateDeal('d1', { score: 5, comment: 'ok' })

    expect(dealsApi.rate).toHaveBeenCalledWith('d1', { score: 5, comment: 'ok' })
    expect(result).toEqual(rated)
    expect(store.items).toEqual([rated])
    expect(store.current).toEqual(rated)
  })
})
