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

const AUCTION_STATUSES: readonly AuctionStatus[] = ['OPEN', 'CLOSED', 'CANCELLED']
const DEAL_STATUSES: readonly DealStatus[] = ['PROPOSED', 'ACCEPTED', 'COMPLETED', 'CANCELLED']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isAuctionStatus(value: unknown): value is AuctionStatus {
  return typeof value === 'string' && AUCTION_STATUSES.includes(value as AuctionStatus)
}

function isDealStatus(value: unknown): value is DealStatus {
  return typeof value === 'string' && DEAL_STATUSES.includes(value as DealStatus)
}

function isAuctionWinner(value: unknown): value is AuctionWinner {
  return (
    isRecord(value) &&
    typeof value.bidderId === 'string' &&
    typeof value.username === 'string' &&
    typeof value.price === 'string'
  )
}

/**
 * Validate an SSE frame against the documented shape for its type. Frames for
 * another auction or with missing/ill-typed fields are ignored, never applied.
 */
function parseEvent(data: unknown, auctionId: string): AuctionEvent | null {
  try {
    const parsed: unknown = typeof data === 'string' ? JSON.parse(data) : data
    if (!isRecord(parsed) || parsed.auctionId !== auctionId) return null

    switch (parsed.type) {
      case 'bid.count':
        return typeof parsed.bidCount === 'number' && Number.isFinite(parsed.bidCount)
          ? { type: 'bid.count', auctionId, bidCount: parsed.bidCount }
          : null
      case 'auction.closed': {
        if (!isAuctionStatus(parsed.status)) return null
        const winner = parsed.winner
        if (winner !== null && !isAuctionWinner(winner)) return null
        return {
          type: 'auction.closed',
          auctionId,
          status: parsed.status,
          winner,
        }
      }
      case 'deal.updated':
        if (typeof parsed.dealId !== 'string' || !isDealStatus(parsed.status)) return null
        if (parsed.acceptBy !== undefined && typeof parsed.acceptBy !== 'string') return null
        return {
          type: 'deal.updated',
          auctionId,
          dealId: parsed.dealId,
          status: parsed.status,
          ...(parsed.acceptBy === undefined ? {} : { acceptBy: parsed.acceptBy }),
        }
      default:
        return null
    }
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
        const parsed = parseEvent(event.data, id)
        if (parsed) this.current = applyEvent(this.current, parsed)
      }
      source.onerror = () => {
        // A stale source may fire after unsubscribe or replacement: never refetch for it.
        if (eventSource !== source) return
        // EventSource reconnects itself; resync over REST.
        void this.fetch(id)
      }
      eventSource = source
    },

    unsubscribe(): void {
      const source = eventSource
      if (!source) return
      // Clear handlers before closing so late events cannot mutate state or refetch.
      eventSource = null
      source.onmessage = null
      source.onerror = null
      source.close()
    },

    clearCurrent(): void {
      this.current = null
    },
  },
})
