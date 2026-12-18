import { defineStore } from 'pinia'
import { bidsApi } from '@/api/client'
import { toErrorMessage } from '@/api/errors'
import type { BidView, PlaceBidPayload, UpdateBidPayload } from '@/types/api'

interface BidState {
  /** The caller's own bids (`GET /bids/mine`); `BidMineItem`s are `BidView`s. */
  mine: BidView[]
  current: BidView | null
  loading: boolean
  error: string | null
}

/** Replace the matching item in `mine`, preserving any listing/deal fields. */
function replaceBid(mine: BidView[], bid: BidView): BidView[] {
  return mine.map((item) => (item.id === bid.id ? { ...item, ...bid } : item))
}

export const useBidStore = defineStore('bid', {
  state: (): BidState => ({
    mine: [],
    current: null,
    loading: false,
    error: null,
  }),

  actions: {
    /** Load the caller's own bids; clears `mine` on failure (no stale data). */
    async fetchMine(): Promise<boolean> {
      this.loading = true
      this.error = null
      try {
        const { data } = await bidsApi.mine()
        this.mine = data
        return true
      } catch (error) {
        this.mine = []
        this.error = toErrorMessage(error, 'Could not load your bids.')
        return false
      } finally {
        this.loading = false
      }
    },

    /**
     * Place or replace own bid. Updates the matching item in `mine` (or appends
     * a new one) on success; on a rejected promise `mine` is left unchanged.
     */
    async place(auctionId: string, payload: PlaceBidPayload): Promise<BidView | null> {
      this.loading = true
      this.error = null
      try {
        const { data } = await bidsApi.place(auctionId, payload)
        const exists = this.mine.some((item) => item.id === data.id)
        this.mine = exists ? replaceBid(this.mine, data) : [...this.mine, data]
        this.current = data
        return data
      } catch (error) {
        this.error = toErrorMessage(error, 'Could not place this bid.')
        return null
      } finally {
        this.loading = false
      }
    },

    /** Edit own bid; updates the matching item in `mine`. */
    async update(bidId: string, patch: UpdateBidPayload): Promise<BidView | null> {
      this.loading = true
      this.error = null
      try {
        const { data } = await bidsApi.update(bidId, patch)
        this.mine = replaceBid(this.mine, data)
        this.current = data
        return data
      } catch (error) {
        this.error = toErrorMessage(error, 'Could not update this bid.')
        return null
      } finally {
        this.loading = false
      }
    },

    /** Withdraw own bid; updates the matching item's status in `mine`. */
    async withdraw(bidId: string): Promise<BidView | null> {
      this.loading = true
      this.error = null
      try {
        const { data } = await bidsApi.withdraw(bidId)
        this.mine = replaceBid(this.mine, data)
        this.current = data
        return data
      } catch (error) {
        this.error = toErrorMessage(error, 'Could not withdraw this bid.')
        return null
      } finally {
        this.loading = false
      }
    },

    clearCurrent(): void {
      this.current = null
    },
  },
})