import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios'
import type {
  AuthUser,
  LoginPayload,
  Me,
  Port,
  PortsQuery,
  ProfilePatch,
  PublicUser,
  RegisterPayload,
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

let refreshPromise: Promise<void> | null = null

export function refreshSession(): Promise<void> {
  if (!refreshPromise) {
    refreshPromise = api
      .post<{ ok: boolean }>('/auth/refresh')
      .then(() => undefined)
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

    if (status !== 401 || !config || config._retry || isAuthEndpoint(config.url)) {
      return Promise.reject(error)
    }

    // A 401 on a normal endpoint means the short-lived access cookie has
    // probably expired. Refresh once, then retry the original request once.
    config._retry = true
    try {
      await refreshSession()
      return await api.request(config)
    } catch {
      unauthorizedHandler?.()
      return Promise.reject(error)
    }
  },
)

export const authApi = {
  register: (payload: RegisterPayload) => api.post<AuthUser>('/auth/register', payload),
  login: (payload: LoginPayload) => api.post<AuthUser>('/auth/login', payload),
  refresh: () => api.post<{ ok: boolean }>('/auth/refresh'),
  logout: () => api.post<{ ok: boolean }>('/auth/logout'),
}

export const usersApi = {
  me: () => api.get<Me>('/users/me'),
  updateProfile: (patch: ProfilePatch) => api.patch<Me>('/users/me/profile', patch),
  publicProfile: (id: string) => api.get<PublicUser>(`/users/${id}`),
}

export const portsApi = {
  list: (params: PortsQuery = {}) => api.get<Port[]>('/ports', { params }),
}
