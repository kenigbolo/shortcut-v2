import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { AxiosResponse } from 'axios'
import { bidsApi } from '@/api/client'
import { useBidStore } from '@/stores/bid'
import type { BidMineItem, BidView } from '@/types/api'

vi.mock('@/api/client', () => ({
  authApi: { register: vi.fn(), login: vi.fn(), logout: vi.fn() },
  usersApi: { me: vi.fn(), updateProfile: vi.fn(), publicProfile: vi.fn() },
  portsApi: { list: vi.fn() },
  cargosApi: { list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), cancel: vi.fn() },
  shipsApi: { list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), cancel: vi.fn() },
  auctionsApi: { get: vi.fn(), eventsUrl: vi.fn() },
  bidsApi: { place: vi.fn(), update: vi.fn(), withdraw: vi.fn(), mine: vi.fn() },
  dealsApi: { list: vi.fn(), get: vi.fn(), reject: vi.fn(), complete: vi.fn(), cancel: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}))

const createdBid: BidView = {
  id: 'b1',
  bidderId: 'u-ship',
  price: '12400.00',
  note: 'Prompt shipment',
  status: 'ACTIVE',
  createdAt: '2026-11-29T10:00:00.000Z',
}

const mineItem: BidMineItem = {
  ...createdBid,
  auctionId: 'a1',
  listing: { id: 'cargo-1', kind: 'cargo', from: 'Lisbon', to: 'Rotterdam', date: '2026-12-10T00:00:00.000Z' },
  deal: null,
}

function axiosResponse<T>(data: T): AxiosResponse<T> {
  return { data } as AxiosResponse<T>
}

describe('useBidStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('fetchMine loads bids and clears state on failure', async () => {
    const store = useBidStore()
    vi.mocked(bidsApi.mine).mockResolvedValueOnce(axiosResponse([mineItem]))
    await store.fetchMine()
    expect(store.mine).toEqual([mineItem])
    expect(store.loading).toBe(false)
    expect(store.error).toBeNull()

    vi.mocked(bidsApi.mine).mockRejectedValueOnce(new Error('nope'))
    await store.fetchMine()
    expect(store.mine).toEqual([]) // no stale data after a failed fetch
    expect(store.error).toBe('nope')
  })

  it('place appends to mine after a successful POST', async () => {
    const store = useBidStore()
    vi.mocked(bidsApi.place).mockResolvedValueOnce(axiosResponse(createdBid))

    const result = await store.place('a1', { price: '12400.00', note: 'Prompt shipment' })

    expect(bidsApi.place).toHaveBeenCalledWith('a1', { price: '12400.00', note: 'Prompt shipment' })
    expect(result).toEqual(createdBid)
    expect(store.mine).toHaveLength(1)
    expect(store.mine[0]).toMatchObject({ id: 'b1', price: '12400.00', status: 'ACTIVE' })
  })

  it('place replaces an existing bid instead of duplicating it', async () => {
    const store = useBidStore()
    store.mine = [mineItem]
    const updated: BidView = { ...createdBid, price: '13000.00' }
    vi.mocked(bidsApi.place).mockResolvedValueOnce(axiosResponse(updated))

    const result = await store.place('a1', { price: '13000.00' })

    expect(result).toEqual(updated)
    expect(store.mine).toHaveLength(1)
    expect(store.mine[0]?.price).toBe('13000.00')
  })

  it('place leaves mine unchanged on a rejected promise', async () => {
    const store = useBidStore()
    store.mine = [mineItem]
    vi.mocked(bidsApi.place).mockRejectedValueOnce(new Error('Auction is closed'))

    const result = await store.place('a1', { price: '1.00' })

    expect(result).toBeNull()
    expect(store.mine).toEqual([mineItem])
    expect(store.mine).toHaveLength(1)
  })

  it('update sends price/note and updates the matching item', async () => {
    const store = useBidStore()
    store.mine = [mineItem]
    const updated: BidView = { ...createdBid, price: '12000.00' }
    vi.mocked(bidsApi.update).mockResolvedValueOnce(axiosResponse(updated))

    await store.update('b1', { price: '12000.00' })

    expect(bidsApi.update).toHaveBeenCalledWith('b1', { price: '12000.00' })
    expect(store.mine[0]?.price).toBe('12000.00')
  })

  it('withdraw updates the matching item status', async () => {
    const store = useBidStore()
    store.mine = [mineItem]
    vi.mocked(bidsApi.withdraw).mockResolvedValueOnce(axiosResponse({ ...createdBid, status: 'WITHDRAWN' as const }))

    await store.withdraw('b1')

    expect(bidsApi.withdraw).toHaveBeenCalledWith('b1')
    expect(store.mine[0]?.status).toBe('WITHDRAWN')
    expect(store.mine[0]?.id).toBe('b1')
  })

  it('withdraw leaves state unchanged on a rejected promise', async () => {
    const store = useBidStore()
    store.mine = [mineItem]
    vi.mocked(bidsApi.withdraw).mockRejectedValueOnce(new Error('nope'))

    await store.withdraw('b1')

    expect(store.mine[0]?.status).toBe('ACTIVE')
  })
})
