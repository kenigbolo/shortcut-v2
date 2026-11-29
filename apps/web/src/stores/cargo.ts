import { defineStore } from 'pinia'
import { cargosApi } from '@/api/client'
import { toErrorMessage } from '@/api/errors'
import type {
  Cargo,
  CargoFilters,
  CreateCargoPayload,
  UpdateCargoPayload,
} from '@/types/api'

interface CargoState {
  items: Cargo[]
  total: number
  page: number
  limit: number
  loading: boolean
  error: string | null
  current: Cargo | null
}

export const useCargoStore = defineStore('cargo', {
  state: (): CargoState => ({
    items: [],
    total: 0,
    page: 1,
    limit: 20,
    loading: false,
    error: null,
    current: null,
  }),

  actions: {
    async fetchList(filters: CargoFilters = {}): Promise<boolean> {
      this.loading = true
      this.error = null
      try {
        const { data } = await cargosApi.list(filters)
        this.items = data.data
        this.total = data.total
        this.page = data.page
        this.limit = data.limit
        return true
      } catch (error) {
        // Never leave listings from a previous filter on screen after a failure.
        this.items = []
        this.total = 0
        this.error = toErrorMessage(error, 'Could not load cargo listings.')
        return false
      } finally {
        this.loading = false
      }
    },

    /** Detail responses include `ownerId` and the owner's username for owners. */
    async fetchOne(id: string): Promise<Cargo | null> {
      this.loading = true
      this.error = null
      try {
        const { data } = await cargosApi.get(id)
        this.current = data
        return data
      } catch (error) {
        this.current = null
        this.error = toErrorMessage(error, 'Could not load this cargo listing.')
        return null
      } finally {
        this.loading = false
      }
    },

    async create(payload: CreateCargoPayload): Promise<Cargo | null> {
      this.loading = true
      this.error = null
      try {
        const { data } = await cargosApi.create(payload)
        this.current = data
        return data
      } catch (error) {
        this.current = null
        this.error = toErrorMessage(error, 'Could not post this cargo listing.')
        return null
      } finally {
        this.loading = false
      }
    },

    async update(id: string, patch: UpdateCargoPayload): Promise<Cargo | null> {
      this.loading = true
      this.error = null
      try {
        const { data } = await cargosApi.update(id, patch)
        this.current = data
        return data
      } catch (error) {
        this.error = toErrorMessage(error, 'Could not save this cargo listing.')
        return null
      } finally {
        this.loading = false
      }
    },

    async cancel(id: string): Promise<Cargo | null> {
      this.loading = true
      this.error = null
      try {
        const { data } = await cargosApi.cancel(id)
        this.current = data
        return data
      } catch (error) {
        this.error = toErrorMessage(error, 'Could not cancel this cargo listing.')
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
