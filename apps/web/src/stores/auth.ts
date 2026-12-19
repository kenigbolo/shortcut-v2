import { defineStore, getActivePinia } from 'pinia'
import { authApi, usersApi } from '@/api/client'
import { isUnauthorized, toErrorMessage } from '@/api/errors'
import { useProfileStore } from '@/stores/profile'
import type { AuthUser, LoginPayload, Me, RegisterPayload } from '@/types/api'

interface AuthState {
  user: Me | null
  loading: boolean
  /** Error of the last sign-in / sign-up attempt. */
  error: string | null
  /** Error of the last session probe. Kept apart from `error` so a failed probe never looks like a failed form submission. */
  sessionError: string | null
  /**
   * True once we know whether a cookie session exists. It is only set after a
   * definitive answer (a 200 or a 401); a network failure leaves it false so
   * the next navigation can probe again.
   */
  sessionChecked: boolean
  /**
   * True when the current payload came from `/users/me` and therefore carries
   * the full profile (a login payload does not).
   */
  hydrated: boolean
}

function toMe(user: AuthUser): Me {
  return {
    ...user,
    profile: null,
    cargoProfile: null,
    shipProfile: null,
    brokerProfile: null,
    rating: { average: null, count: 0 },
  }
}

/**
 * The session probe runs in front of every navigation while the session state
 * is unknown, so it must fail fast instead of blocking the whole app.
 */
const PROBE_TIMEOUT = 8000

/**
 * The profile store lives in the same pinia instance as the auth store, but
 * importing it here would create a cycle (the profile store must never import
 * the auth store). Resolve it lazily through the active pinia instead.
 */
function profileStore() {
  const active = getActivePinia()
  if (!active) return null
  return useProfileStore(active)
}

/** In-flight probes, per pinia instance, so concurrent callers share one request. */
const pendingProbes = new WeakMap<object, Promise<boolean>>()

export const useAuthStore = defineStore('auth', {
  state: (): AuthState => ({
    user: null,
    loading: false,
    error: null,
    sessionError: null,
    sessionChecked: false,
    hydrated: false,
  }),

  getters: {
    isAuthenticated: (state): boolean => state.user !== null,
    /** True while we still do not know whether a cookie session exists. */
    sessionUnknown: (state): boolean => !state.sessionChecked && state.user === null,
  },

  actions: {
    async register(payload: RegisterPayload): Promise<boolean> {
      this.loading = true
      this.error = null
      try {
        const { data } = await authApi.register(payload)
        this.user = toMe(data)
        this.hydrated = false
        this.sessionChecked = true
        this.clearProfileState()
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
        this.hydrated = false
        this.sessionChecked = true
        this.clearProfileState()
        return true
      } catch (error) {
        this.user = null
        this.error = toErrorMessage(error, 'Email or password is incorrect.')
        return false
      } finally {
        this.loading = false
      }
    },

    /**
     * Probe the current session. A successful response means "signed in", a
     * 401 means "signed out"; anything else (network error, 5xx) leaves the
     * session state unknown and `sessionChecked` untouched.
     *
     * Concurrent callers share a single request.
     */
    async fetchMe(): Promise<boolean> {
      const active = getActivePinia()
      if (active) {
        const pending = pendingProbes.get(active)
        if (pending) return pending
      }

      const probe = this.probeSession()
      if (active) pendingProbes.set(active, probe)
      try {
        return await probe
      } finally {
        if (active) pendingProbes.delete(active)
      }
    },

    async probeSession(): Promise<boolean> {
      this.loading = true
      this.sessionError = null
      try {
        const { data } = await usersApi.me(PROBE_TIMEOUT)
        this.user = data
        this.hydrated = true
        this.sessionChecked = true
        // Mirror the payload in the profile store so the profile screen does
        // not have to ask the API for the very same data again.
        this.hydrateProfileState(data)
        return true
      } catch (error) {
        this.user = null
        this.hydrated = false
        if (isUnauthorized(error)) {
          // Definitive: there is no session.
          this.sessionChecked = true
          this.sessionError = null
        } else {
          // Unknown: the server never answered, so keep probing on the next
          // navigation instead of pretending the visitor is signed out.
          this.sessionChecked = false
          this.sessionError = toErrorMessage(error, 'Could not restore your session.')
        }
        this.clearProfileState()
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
        this.hydrated = false
        this.sessionChecked = true
        this.loading = false
        this.clearProfileState()
      }
    },

    /** Replace the signed-in user (e.g. after a profile update). */
    setUser(user: Me): void {
      this.user = user
    },

    /** Drop every piece of user-scoped state held by the other stores. */
    clearProfileState(): void {
      profileStore()?.clear()
    },

    /** Seed the profile store with an already loaded `/users/me` payload. */
    hydrateProfileState(user: Me): void {
      profileStore()?.hydrate(user)
    },

    clearSession(): void {
      this.user = null
      this.error = null
      this.sessionError = null
      this.hydrated = false
      this.sessionChecked = true
      this.clearProfileState()
    },
  },
})
