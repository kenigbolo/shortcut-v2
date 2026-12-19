import { defineStore } from 'pinia'
import { dealsApi } from '@/api/client'
import { toErrorMessage } from '@/api/errors'
import type { CreateRatingPayload, DealView } from '@/types/api'

interface DealState {
  items: DealView[]
  current: DealView | null
  loading: boolean
  error: string | null
}

/** Replace the matching deal in `items`, or leave the list unchanged. */
function replaceDeal(items: DealView[], deal: DealView): DealView[] {
  return items.map((item) => (item.id === deal.id ? deal : item))
}

export const useDealStore = defineStore('deal', {
  state: (): DealState => ({
    items: [],
    current: null,
    loading: false,
    error: null,
  }),

  actions: {
    /** Load the caller's deals; clears `items` on failure (no stale data). */
    async fetchList(): Promise<boolean> {
      this.loading = true
      this.error = null
      try {
        const { data } = await dealsApi.list()
        this.items = data
        return true
      } catch (error) {
        this.items = []
        this.error = toErrorMessage(error, 'Could not load your deals.')
        return false
      } finally {
        this.loading = false
      }
    },

    /** Load one deal; clears current on failure (no stale data). */
    async fetchOne(id: string): Promise<DealView | null> {
      this.loading = true
      this.error = null
      try {
        const { data } = await dealsApi.get(id)
        this.current = data
        return data
      } catch (error) {
        this.current = null
        this.error = toErrorMessage(error, 'Could not load this deal.')
        return null
      } finally {
        this.loading = false
      }
    },

    /** Seller rejects a PROPOSED deal; `reason` required; replaces the item. */
    async reject(id: string, reason: string): Promise<DealView | null> {
      return this.mutate(() => dealsApi.reject(id, reason), 'Could not reject this deal.')
    },

    /** Either participant completes an ACCEPTED deal; sends no body. */
    async complete(id: string): Promise<DealView | null> {
      return this.mutate(() => dealsApi.complete(id), 'Could not complete this deal.')
    },

    /** Either participant cancels before COMPLETED; `reason` required. */
    async cancel(id: string, reason: string): Promise<DealView | null> {
      return this.mutate(() => dealsApi.cancel(id, reason), 'Could not cancel this deal.')
    },

    /** Rate the counterparty after a completed deal; replaces the item. */
    async rateDeal(id: string, payload: CreateRatingPayload): Promise<DealView | null> {
      return this.mutate(() => dealsApi.rate(id, payload), 'Could not submit rating.')
    },

    async mutate(
      request: () => Promise<{ data: DealView }>,
      fallback: string,
    ): Promise<DealView | null> {
      this.loading = true
      this.error = null
      try {
        const { data } = await request()
        this.items = replaceDeal(this.items, data)
        this.current = data
        return data
      } catch (error) {
        this.error = toErrorMessage(error, fallback)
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
