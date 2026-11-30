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

  it('ignores malformed bid.count frames without changing state or throwing', async () => {
    const auction = useAuctionStore()
    await auction.fetch('a1')
    auction.subscribe('a1')

    expect(() => {
      mockEventSource.emitMessage({ type: 'bid.count', auctionId: 'a1' })
      mockEventSource.emitMessage({ type: 'bid.count', auctionId: 'a1', bidCount: '9' })
      mockEventSource.emitMessage({ type: 'bid.count', auctionId: 'a1', bidCount: null })
      mockEventSource.emitMessage('{ not json')
      mockEventSource.emitMessage(null)
      mockEventSource.emitMessage({ type: 'bid.count', bidCount: 99 })
    }).not.toThrow()

    expect(auction.current?.bidCount).toBe(2)
  })

  it('ignores malformed auction.closed frames without changing state', async () => {
    const auction = useAuctionStore()
    await auction.fetch('a1')
    auction.subscribe('a1')

    expect(() => {
      mockEventSource.emitMessage({
        type: 'auction.closed',
        auctionId: 'a1',
        status: 'CLOSED',
        winner: { bidderId: 'u9', username: 'shipline' },
      })
      mockEventSource.emitMessage({
        type: 'auction.closed',
        auctionId: 'a1',
        status: 'CLOSED',
        winner: { bidderId: 'u9', price: '12400.00' },
      })
      mockEventSource.emitMessage({
        type: 'auction.closed',
        auctionId: 'a1',
        status: 'CLOSED',
        winner: { username: 'shipline', price: '12400.00' },
      })
      mockEventSource.emitMessage({ type: 'auction.closed', auctionId: 'a1', status: 'CLOSED' })
      mockEventSource.emitMessage({ type: 'auction.closed', auctionId: 'a1', status: 'NOPE', winner: null })
    }).not.toThrow()

    expect(auction.current?.status).toBe('OPEN')
    expect(auction.current?.winner).toBeNull()
  })

  it('applies well-typed frames, including winner null and other auction ids are ignored', async () => {
    const auction = useAuctionStore()
    await auction.fetch('a1')
    auction.subscribe('a1')

    mockEventSource.emitMessage({ type: 'bid.count', auctionId: 'other', bidCount: 99 })
    expect(auction.current?.bidCount).toBe(2)

    mockEventSource.emitMessage({ type: 'auction.closed', auctionId: 'other', status: 'CLOSED', winner: null })
    expect(auction.current?.status).toBe('OPEN')

    mockEventSource.emitMessage({ type: 'deal.updated', auctionId: 'other', dealId: 'd1', status: 'ACCEPTED' })
    expect(auction.current?.status).toBe('OPEN')

    mockEventSource.emitMessage({ type: 'bid.count', auctionId: 'a1', bidCount: 5 })
    mockEventSource.emitMessage({ type: 'auction.closed', auctionId: 'a1', status: 'CANCELLED', winner: null })
    expect(auction.current?.bidCount).toBe(5)
    expect(auction.current?.status).toBe('CANCELLED')
    expect(auction.current?.winner).toBeNull()
  })

  it('does not refetch or repopulate state when a late error fires after unsubscribe', async () => {
    const auction = useAuctionStore()
    await auction.fetch('a1')
    auction.subscribe('a1')
    const lateError = mockEventSource.onerror
    expect(lateError).not.toBeNull()

    auction.unsubscribe()
    expect(mockEventSource.close).toHaveBeenCalled()
    expect(mockEventSource.onmessage).toBeNull()
    expect(mockEventSource.onerror).toBeNull()

    auction.clearCurrent()
    mockApiGet.mockClear()
    lateError?.(new Event('error'))
    await Promise.resolve()

    expect(mockApiGet).not.toHaveBeenCalled()
    expect(auction.current).toBeNull()
  })

  it('does not refetch when an error fires on a source replaced by a new subscribe', async () => {
    const auction = useAuctionStore()
    await auction.fetch('a1')
    auction.subscribe('a1')
    const staleError = mockEventSource.onerror
    const staleSource = mockEventSource

    auction.subscribe('a1')
    expect(staleSource).not.toBe(mockEventSource)
    auction.clearCurrent()
    mockApiGet.mockClear()

    staleError?.(new Event('error'))
    await Promise.resolve()

    expect(mockApiGet).not.toHaveBeenCalled()
    expect(auction.current).toBeNull()
  })
})
