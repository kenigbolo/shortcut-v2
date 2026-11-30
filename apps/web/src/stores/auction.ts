import { defineStore } from 'pinia'
import { auctionsApi } from '@/api/client'
import { toErrorMessage } from '@/api/errors'
import type { AuctionStatus, AuctionSummary, AuctionWinner, DealStatus } from '@/types/api'

/** SSE `bid.count`. */
export interface BidCountEvent {
  type: 'bid.count'
  auctionId: string
  bidCount: number
}

/** SSE `auction.closed`. */
export interface AuctionClosedEvent {
  type: 'auction.closed'
  auctionId: string
  status: AuctionStatus
  winner: AuctionWinner | null
}

/** SSE `deal.updated`. No bid amounts. */
export interface DealUpdatedEvent {
  type: 'deal.updated'
  auctionId: string
  dealId: string
  status: DealStatus
  acceptBy?: string
}

export type AuctionEvent = BidCountEvent | AuctionClosedEvent | DealUpdatedEvent

interface AuctionState {
  items: AuctionSummary[]
  current: AuctionSummary | null
  loading: boolean
  error: string | null
}

// EventSource is not part of Pinia state; it is not serializable.
let eventSource: EventSource | null = null

function parseEvent(data: unknown): AuctionEvent | null {
  try {
    const parsed: unknown = typeof data === 'string' ? JSON.parse(data) : data
    if (parsed && typeof parsed === 'object' && 'type' in parsed) {
      return parsed as AuctionEvent
    }
    return null
  } catch {
    return null
  }
}

/** Apply an SSE event to the current summary, if it targets it. */
function applyEvent(current: AuctionSummary | null, event: AuctionEvent): AuctionSummary | null {
  if (!current || current.id !== event.auctionId) return current
  switch (event.type) {
    case 'bid.count':
      return { ...current, bidCount: event.bidCount }
    case 'auction.closed':
      return { ...current, status: event.status, winner: event.winner }
    case 'deal.updated':
      // No deal field on AuctionSummary; deal stores consume this event.
      return current
    default:
      return current
  }
}

export const useAuctionStore = defineStore('auction', {
  state: (): AuctionState => ({
    items: [],
    current: null,
    loading: false,
    error: null,
  }),

  actions: {
    /** Load one auction summary; clears current on failure (no stale data). */
    async fetch(id: string): Promise<AuctionSummary | null> {
      this.loading = true
      this.error = null
      try {
        const { data } = await auctionsApi.get(id)
        this.current = data
        return data
      } catch (error) {
        this.current = null
        this.error = toErrorMessage(error, 'Could not load this auction.')
        return null
      } finally {
        this.loading = false
      }
    },

    /**
     * Open the auction's SSE stream (`withCredentials`). `bid.count` /
     * `auction.closed` update `current`. On error the stream reconnects
     * itself; we also refetch over REST. `unsubscribe()` closes the stream.
     */
    subscribe(id: string): void {
      this.unsubscribe()
      const source = new EventSource(auctionsApi.eventsUrl(id), { withCredentials: true })
      source.onmessage = (event: MessageEvent) => {
        const parsed = parseEvent(event.data)
        if (parsed) this.current = applyEvent(this.current, parsed)
      }
      source.onerror = () => {
        // EventSource reconnects itself; resync over REST.
        void this.fetch(id)
      }
      eventSource = source
    },

    unsubscribe(): void {
      eventSource?.close()
      eventSource = null
    },

    clearCurrent(): void {
      this.current = null
    },
  },
})
