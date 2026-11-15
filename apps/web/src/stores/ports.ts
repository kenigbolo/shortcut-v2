import { defineStore } from 'pinia'
import { portsApi } from '@/api/client'
import { toErrorMessage } from '@/api/errors'
import type { Port } from '@/types/api'

interface PortsState {
  ports: Port[]
  loading: boolean
  error: string | null
}

export const usePortsStore = defineStore('ports', {
  state: (): PortsState => ({
    ports: [],
    loading: false,
    error: null,
  }),

  actions: {
    async fetchPorts(limit = 20): Promise<boolean> {
      if (this.ports.length >= limit) return true

      this.loading = true
      this.error = null
      try {
        const { data } = await portsApi.list({ page: 1, limit })
        // Concurrent calls can resolve out of order (e.g. landing asks for 8,
        // the ports page for 100). Keep the richest result.
        if (data.length >= this.ports.length) this.ports = data
        return true
      } catch (error) {
        this.error = toErrorMessage(error, 'Could not load ports right now.')
        return false
      } finally {
        this.loading = false
      }
    },
  },
})
