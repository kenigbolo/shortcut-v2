import { defineStore } from 'pinia'
import { usersApi } from '@/api/client'
import { toErrorMessage } from '@/api/errors'
import type { Me, ProfilePatch } from '@/types/api'

interface ProfileState {
  me: Me | null
  loading: boolean
  saving: boolean
  error: string | null
}

export const useProfileStore = defineStore('profile', {
  state: (): ProfileState => ({
    me: null,
    loading: false,
    saving: false,
    error: null,
  }),

  actions: {
    async fetchMe(): Promise<boolean> {
      this.loading = true
      this.error = null
      try {
        const { data } = await usersApi.me()
        this.me = data
        return true
      } catch (error) {
        this.error = toErrorMessage(error, 'Could not load your profile.')
        return false
      } finally {
        this.loading = false
      }
    },

    async updateProfile(patch: ProfilePatch): Promise<boolean> {
      this.saving = true
      this.error = null
      try {
        const { data } = await usersApi.updateProfile(patch)
        this.me = data
        return true
      } catch (error) {
        this.error = toErrorMessage(error, 'Could not save your profile.')
        return false
      } finally {
        this.saving = false
      }
    },

    clear(): void {
      this.me = null
      this.error = null
      this.loading = false
      this.saving = false
    },
  },
})
