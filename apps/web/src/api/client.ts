import axios, { isAxiosError, type AxiosError, type InternalAxiosRequestConfig } from 'axios'
import type {
  AuthUser,
  Cargo,
  CargoFilters,
  CreateCargoPayload,
  CreateShipPayload,
  ListingResponse,
  LoginPayload,
  Me,
  Port,
  PortsQuery,
  ProfilePatch,
  PublicUser,
  RegisterPayload,
  Ship,
  ShipFilters,
  UpdateCargoPayload,
  UpdateShipPayload,
} from '@/types/api'

const baseURL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000'

export const api = axios.create({
  baseURL,
  withCredentials: true,
  timeout: 15000,
})

type RetryableConfig = InternalAxiosRequestConfig & { _retry?: boolean }

const AUTH_ENDPOINTS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout']

function isAuthEndpoint(url: string | undefined): boolean {
  if (!url) return false
  return AUTH_ENDPOINTS.some((path) => url === path || url.endsWith(path))
}

let unauthorizedHandler: (() => void) | null = null

/**
 * Registered by the app bootstrap so a failed refresh can clear auth state and
 * send the visitor back to the login screen without the API layer importing
 * the router or stores (which would create a cycle).
 */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler
}

function notifyUnauthorized(): void {
  try {
    unauthorizedHandler?.()
  } catch {
    // A broken handler must never break the request that triggered it.
  }
}

let refreshPromise: Promise<void> | null = null

/**
 * A failed refresh only proves that the session is gone when the refresh
 * endpoint itself answered 401/403. A network error or a 5xx means we simply
 * do not know, so the session must be kept and the original failure surfaced.
 */
function isDefinitiveRefreshFailure(error: unknown): boolean {
  if (!isAxiosError(error)) return false
  const status = error.response?.status
  return status === 401 || status === 403
}

/**
 * Refresh the httpOnly session cookie. Concurrent callers share a single
 * in-flight request so a burst of 401s never triggers a refresh stampede.
 */
export function refreshSession(): Promise<void> {
  if (!refreshPromise) {
    refreshPromise = api
      .post<{ ok: boolean }>('/auth/refresh')
      .then(() => undefined)
      .catch((error: unknown) => {
        if (isDefinitiveRefreshFailure(error)) {
          // The refresh endpoint rejected us: the cookie session is gone.
          notifyUnauthorized()
        }
        throw error
      })
      .finally(() => {
        refreshPromise = null
      })
  }
  return refreshPromise
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const config = error.config as RetryableConfig | undefined
    const status = error.response?.status

    // Only a 401 on a protected endpoint can be repaired with a refresh.
    // Auth endpoints are excluded: a wrong password or a failed refresh must
    // never trigger a refresh loop.
    if (status !== 401 || !config || isAuthEndpoint(config.url)) {
      return Promise.reject(error)
    }

    if (config._retry) {
      // The retried request was rejected again: the session is really gone.
      notifyUnauthorized()
      return Promise.reject(error)
    }

    // A 401 on a normal endpoint means the short-lived access cookie has
    // probably expired. Refresh once, then retry the original request once.
    config._retry = true
    try {
      await refreshSession()
      return await api.request(config)
    } catch {
      // Surface the original 401, not the refresh failure. The session handler
      // only runs when the refresh endpoint definitively rejected the cookie.
      return Promise.reject(error)
    }
  },
)

export const authApi = {
  register: (payload: RegisterPayload) => api.post<AuthUser>('/auth/register', payload),
  login: (payload: LoginPayload) => api.post<AuthUser>('/auth/login', payload),
  logout: () => api.post<{ ok: boolean }>('/auth/logout'),
}

export const usersApi = {
  /** `timeout` lets the session probe fail fast instead of blocking navigation. */
  me: (timeout?: number) => api.get<Me>('/users/me', timeout ? { timeout } : undefined),
  updateProfile: (patch: ProfilePatch) => api.patch<Me>('/users/me/profile', patch),
  publicProfile: (id: string) => api.get<PublicUser>(`/users/${encodeURIComponent(id)}`),
}

export const portsApi = {
  list: (params: PortsQuery = {}) => api.get<Port[]>('/ports', { params }),
}

export const cargosApi = {
  /** Filters are passed straight to axios; `undefined` keys are left unset. */
  list: (filters: CargoFilters = {}) => api.get<ListingResponse<Cargo>>('/cargos', { params: filters }),
  get: (id: string) => api.get<Cargo>(`/cargos/${encodeURIComponent(id)}`),
  create: (payload: CreateCargoPayload) => api.post<Cargo>('/cargos', payload),
  update: (id: string, patch: UpdateCargoPayload) =>
    api.patch<Cargo>(`/cargos/${encodeURIComponent(id)}`, patch),
  cancel: (id: string) => api.delete<Cargo>(`/cargos/${encodeURIComponent(id)}`),
}

export const shipsApi = {
  /** Filters are passed straight to axios; `undefined` keys are left unset. */
  list: (filters: ShipFilters = {}) => api.get<ListingResponse<Ship>>('/ships', { params: filters }),
  get: (id: string) => api.get<Ship>(`/ships/${encodeURIComponent(id)}`),
  create: (payload: CreateShipPayload) => api.post<Ship>('/ships', payload),
  update: (id: string, patch: UpdateShipPayload) =>
    api.patch<Ship>(`/ships/${encodeURIComponent(id)}`, patch),
  cancel: (id: string) => api.delete<Ship>(`/ships/${encodeURIComponent(id)}`),
}
