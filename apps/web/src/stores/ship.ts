import { defineStore } from 'pinia'
import { shipsApi } from '@/api/client'
import { toErrorMessage } from '@/api/errors'
import type {
  CreateShipPayload,
  Ship,
  ShipFilters,
  UpdateShipPayload,
} from '@/types/api'

interface ShipState {
  items: Ship[]
  total: number
  page: number
  limit: number
  loading: boolean
  error: string | null
  current: Ship | null
}

export const useShipStore = defineStore('ship', {
  state: (): ShipState => ({
    items: [],
    total: 0,
    page: 1,
    limit: 20,
    loading: false,
    error: null,
    current: null,
  }),

  actions: {
    async fetchList(filters: ShipFilters = {}): Promise<boolean> {
      this.loading = true
      this.error = null
      try {
        const { data } = await shipsApi.list(filters)
        this.items = data.data
        this.total = data.total
        this.page = data.page
        this.limit = data.limit
        return true
      } catch (error) {
        // Never leave listings from a previous filter on screen after a failure.
        this.items = []
        this.total = 0
        this.error = toErrorMessage(error, 'Could not load ship listings.')
        return false
      } finally {
        this.loading = false
      }
    },

    /** Detail responses include `ownerId` and the owner's username for owners. */
    async fetchOne(id: string): Promise<Ship | null> {
      this.loading = true
      this.error = null
      try {
        const { data } = await shipsApi.get(id)
        this.current = data
        return data
      } catch (error) {
        this.current = null
        this.error = toErrorMessage(error, 'Could not load this ship listing.')
        return null
      } finally {
        this.loading = false
      }
    },

    async create(payload: CreateShipPayload): Promise<Ship | null> {
      this.loading = true
      this.error = null
      try {
        const { data } = await shipsApi.create(payload)
        this.current = data
        return data
      } catch (error) {
        this.current = null
        this.error = toErrorMessage(error, 'Could not post this ship listing.')
        return null
      } finally {
        this.loading = false
      }
    },

    async update(id: string, patch: UpdateShipPayload): Promise<Ship | null> {
      this.loading = true
      this.error = null
      try {
        const { data } = await shipsApi.update(id, patch)
        this.current = data
        return data
      } catch (error) {
        this.error = toErrorMessage(error, 'Could not save this ship listing.')
        return null
      } finally {
        this.loading = false
      }
    },

    async cancel(id: string): Promise<Ship | null> {
      this.loading = true
      this.error = null
      try {
        const { data } = await shipsApi.cancel(id)
        this.current = data
        return data
      } catch (error) {
        this.error = toErrorMessage(error, 'Could not cancel this ship listing.')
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
