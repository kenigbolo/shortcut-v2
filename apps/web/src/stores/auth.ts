import { defineStore } from 'pinia'
import { authApi, usersApi } from '@/api/client'
import { toErrorMessage } from '@/api/errors'
import type { AuthUser, LoginPayload, Me, RegisterPayload } from '@/types/api'

interface AuthState {
  user: Me | null
  loading: boolean
  error: string | null
  /** True once we have made one attempt to discover an existing cookie session. */
  sessionChecked: boolean
}

function toMe(user: AuthUser): Me {
  return {
    ...user,
    profile: null,
    cargoProfile: null,
    shipProfile: null,
    brokerProfile: null,
  }
}

export const useAuthStore = defineStore('auth', {
  state: (): AuthState => ({
    user: null,
    loading: false,
    error: null,
    sessionChecked: false,
  }),

  getters: {
    isAuthenticated: (state): boolean => state.user !== null,
  },

  actions: {
    async register(payload: RegisterPayload): Promise<boolean> {
      this.loading = true
      this.error = null
      try {
        const { data } = await authApi.register(payload)
        this.user = toMe(data)
        this.sessionChecked = true
        return true
      } catch (error) {
        this.error = toErrorMessage(error, 'Could not create your account. Please try again.')
        return false
      } finally {
        this.loading = false
      }
    },

    async login(payload: LoginPayload): Promise<boolean> {
      this.loading = true
      this.error = null
      try {
        const { data } = await authApi.login(payload)
        this.user = toMe(data)
        this.sessionChecked = true
        return true
      } catch (error) {
        this.user = null
        this.error = toErrorMessage(error, 'Email or password is incorrect.')
        return false
      } finally {
        this.loading = false
      }
    },

    async fetchMe(): Promise<boolean> {
      this.loading = true
      this.error = null
      try {
        const { data } = await usersApi.me()
        this.user = data
        this.sessionChecked = true
        return true
      } catch (error) {
        this.user = null
        this.sessionChecked = true
        this.error = toErrorMessage(error, 'Could not restore your session.')
        return false
      } finally {
        this.loading = false
      }
    },

    async logout(): Promise<void> {
      this.loading = true
      this.error = null
      try {
        await authApi.logout()
      } catch {
        // The local session is cleared regardless; the cookie may already be gone.
      } finally {
        this.user = null
        this.sessionChecked = true
        this.loading = false
      }
    },

    async refresh(): Promise<boolean> {
      this.loading = true
      this.error = null
      try {
        await authApi.refresh()
        if (!this.user) {
          const { data } = await usersApi.me()
          this.user = data
        }
        this.sessionChecked = true
        return true
      } catch (error) {
        this.user = null
        this.error = toErrorMessage(error, 'Your session has expired. Please sign in again.')
        return false
      } finally {
        this.loading = false
      }
    },

    clearSession(): void {
      this.user = null
      this.error = null
      this.sessionChecked = true
    },
  },
})
