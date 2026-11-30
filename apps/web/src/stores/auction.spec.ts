import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { api } from '@/api/client'
import { useAuctionStore } from '@/stores/auction'
import type { AuctionSummary } from '@/types/api'

const mockApiGet = vi.hoisted(() => vi.fn())

vi.mock('@/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/client')>()
  actual.api.get = mockApiGet
  return actual
})

let mockEventSource: MockEventSource

class MockEventSource {
  url: string
  withCredentials: boolean
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  close = vi.fn()

  constructor(url: string, init?: EventSourceInit) {
    this.url = url
    this.withCredentials = init?.withCredentials ?? false
    mockEventSource = this
  }

  emitMessage(data: unknown): void {
    const payload = typeof data === 'string' ? data : JSON.stringify(data)
    this.onmessage?.({ data: payload } as MessageEvent)
  }

  emitError(): void {
    this.onerror?.(new Event('error'))
  }
}

vi.stubGlobal('EventSource', MockEventSource)

const auctionSummary: AuctionSummary = {
  id: 'a1',
  status: 'OPEN',
  endsAt: '2026-12-10T00:00:00.000Z',
  bidCount: 2,
  winner: null,
}

describe('useAuctionStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    mockApiGet.mockReset()
    mockApiGet.mockResolvedValue({ data: auctionSummary })
  })

  it('fetches an auction and tracks loading/error', async () => {
    const auction = useAuctionStore()
    expect(auction.loading).toBe(false)
    expect(auction.error).toBeNull()

    const pending = auction.fetch('a1')
    expect(auction.loading).toBe(true)
    await pending

    expect(mockApiGet).toHaveBeenCalledWith('/auctions/a1')
    expect(auction.current?.bidCount).toBe(2)
    expect(auction.loading).toBe(false)
    expect(auction.error).toBeNull()
  })

  it('clears current and sets a message when fetch fails', async () => {
    const auction = useAuctionStore()
    await auction.fetch('a1')
    expect(auction.current).not.toBeNull()

    mockApiGet.mockRejectedValueOnce(new Error('boom'))
    const ok = await auction.fetch('a1')

    expect(ok).toBeNull()
    expect(auction.current).toBeNull() // no stale data after a failed fetch
    expect(auction.error).toBe('boom')
    expect(auction.loading).toBe(false)
  })

  it('subscribes to SSE, applies events, refetches on error, and closes on unsubscribe', async () => {
    const auction = useAuctionStore()
    await auction.fetch('a1')
    mockApiGet.mockClear()

    auction.subscribe('a1')
    expect(mockEventSource.url).toBe(`${api.defaults.baseURL}/auctions/a1/events`)
    expect(mockEventSource.withCredentials).toBe(true)

    mockEventSource.emitMessage({ type: 'bid.count', auctionId: 'a1', bidCount: 3 })
    expect(auction.current?.bidCount).toBe(3)

    mockEventSource.emitMessage({
      type: 'auction.closed',
      auctionId: 'a1',
      status: 'CLOSED',
      winner: { bidderId: 'u9', username: 'shipline', price: '12400.00' },
    })
    expect(auction.current?.status).toBe('CLOSED')
    expect(auction.current?.winner).toEqual({ bidderId: 'u9', username: 'shipline', price: '12400.00' })

    // deal.updated does not corrupt the auction summary
    mockEventSource.emitMessage({ type: 'deal.updated', auctionId: 'a1', dealId: 'd1', status: 'ACCEPTED' })
    expect(auction.current?.status).toBe('CLOSED')

    mockEventSource.emitError()
    expect(mockApiGet).toHaveBeenCalledWith('/auctions/a1') // REST refetch on error

    auction.unsubscribe()
    expect(mockEventSource.close).toHaveBeenCalled()
  })

  it('ignores events for other auctions', async () => {
    const auction = useAuctionStore()
    await auction.fetch('a1')
    auction.subscribe('a1')

    mockEventSource.emitMessage({ type: 'bid.count', auctionId: 'other', bidCount: 99 })
    expect(auction.current?.bidCount).toBe(2)
  })
})
