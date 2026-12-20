import { defineStore } from 'pinia'
import { cargosApi, shipsApi } from '@/api/client'
import { toErrorMessage } from '@/api/errors'
import type { CargoMatch, ShipMatch } from '@/types/api'

interface MatchState {
  cargoMatches: CargoMatch[]
  shipMatches: ShipMatch[]
  loading: boolean
  error: string | null
}

export const useMatchStore = defineStore('matches', {
  state: (): MatchState => ({
    cargoMatches: [],
    shipMatches: [],
    loading: false,
    error: null,
  }),

  actions: {
    async fetchCargoMatches(id: string, refresh = false): Promise<boolean> {
      this.loading = true
      this.error = null
      try {
        const { data } = await cargosApi.matches(id, refresh)
        this.cargoMatches = data
        return true
      } catch (error) {
        this.cargoMatches = []
        this.error = toErrorMessage(error, 'Could not load match recommendations.')
        return false
      } finally {
        this.loading = false
      }
    },

    async fetchShipMatches(id: string, refresh = false): Promise<boolean> {
      this.loading = true
      this.error = null
      try {
        const { data } = await shipsApi.matches(id, refresh)
        this.shipMatches = data
        return true
      } catch (error) {
        this.shipMatches = []
        this.error = toErrorMessage(error, 'Could not load match recommendations.')
        return false
      } finally {
        this.loading = false
      }
    },

    clear(): void {
      this.cargoMatches = []
      this.shipMatches = []
      this.error = null
      this.loading = false
    },
  },
})
