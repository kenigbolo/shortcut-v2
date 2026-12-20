import axios, { isAxiosError, type AxiosError, type InternalAxiosRequestConfig } from 'axios'
import type {
  AuctionSummary,
  AuthUser,
  BidMineItem,
  BidView,
  Cargo,
  CargoFilters,
  CargoMatch,
  ConversationView,
  CreateCargoPayload,
  CreateConversationPayload,
  CreateMessagePayload,
  CreateRatingPayload,
  CreateShipPayload,
  DealView,
  ListingResponse,
  LoginPayload,
  Me,
  MessageView,
  PlaceBidPayload,
  Port,
  PortsQuery,
  ProfilePatch,
  PublicUser,
  RegisterPayload,
  Ship,
  ShipFilters,
  ShipMatch,
  UpdateBidPayload,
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
  matches: (id: string, refresh = false) =>
    api.get<CargoMatch[]>(`/cargos/${encodeURIComponent(id)}/matches`, {
      params: refresh ? { refresh: '1' } : undefined,
    }),
  create: (payload: CreateCargoPayload) => api.post<Cargo>('/cargos', payload),
  update: (id: string, patch: UpdateCargoPayload) =>
    api.patch<Cargo>(`/cargos/${encodeURIComponent(id)}`, patch),
  cancel: (id: string) => api.delete<Cargo>(`/cargos/${encodeURIComponent(id)}`),
}

export const auctionsApi = {
  /** Auction summary; `bids`/`ownBid` included per viewer permissions. */
  get: (id: string) => api.get<AuctionSummary>(`/auctions/${encodeURIComponent(id)}`),
  /** SSE stream URL; uses the same base URL as the axios instance. */
  eventsUrl: (id: string) =>
    `${api.defaults.baseURL ?? baseURL}/auctions/${encodeURIComponent(id)}/events`,
}

export const bidsApi = {
  /** Place or replace own bid on an auction. `POST /auctions/:id/bids`. */
  place: (auctionId: string, payload: PlaceBidPayload) =>
    api.post<BidView>(`/auctions/${encodeURIComponent(auctionId)}/bids`, payload),
  /** Edit own bid. `PATCH /bids/:id`. */
  update: (id: string, patch: UpdateBidPayload) =>
    api.patch<BidView>(`/bids/${encodeURIComponent(id)}`, patch),
  /** Withdraw own bid. `DELETE /bids/:id`. */
  withdraw: (id: string) => api.delete<BidView>(`/bids/${encodeURIComponent(id)}`),
  /** The caller's own bids across both auction kinds. `GET /bids/mine`. */
  mine: () => api.get<BidMineItem[]>('/bids/mine'),
}

export const dealsApi = {
  /** The caller's deals. `GET /deals?participant=me`. */
  list: () => api.get<DealView[]>('/deals', { params: { participant: 'me' } }),
  /** One deal; 404 for non-participants. `GET /deals/:id`. */
  get: (id: string) => api.get<DealView>(`/deals/${encodeURIComponent(id)}`),
  /** Seller rejects a PROPOSED deal; `reason` required. `PATCH /deals/:id/reject`. */
  reject: (id: string, reason: string) =>
    api.patch<DealView>(`/deals/${encodeURIComponent(id)}/reject`, { reason }),
  /** Either participant completes an ACCEPTED deal; sends no body. `PATCH /deals/:id/complete`. */
  complete: (id: string) => api.patch<DealView>(`/deals/${encodeURIComponent(id)}/complete`),
  /** Either participant cancels before COMPLETED; `reason` required. `PATCH /deals/:id/cancel`. */
  cancel: (id: string, reason: string) =>
    api.patch<DealView>(`/deals/${encodeURIComponent(id)}/cancel`, { reason }),
  /** Rate the counterparty after a completed deal; returns updated DealView. */
  rate: (id: string, payload: CreateRatingPayload) =>
    api.post<DealView>(`/deals/${encodeURIComponent(id)}/ratings`, payload),
}

export const conversationsApi = {
  /** The caller's inbox. `GET /conversations`. */
  list: () => api.get<ConversationView[]>('/conversations'),
  /** Get-or-create a conversation. `POST /conversations`. */
  create: (payload: CreateConversationPayload) =>
    api.post<ConversationView>('/conversations', payload),
  /** Messages in a conversation (asc). `GET /conversations/:id/messages`. */
  messages: (id: string) =>
    api.get<MessageView[]>(`/conversations/${encodeURIComponent(id)}/messages`),
  /** Send a message. `POST /conversations/:id/messages`. */
  send: (id: string, payload: CreateMessagePayload) =>
    api.post<MessageView>(`/conversations/${encodeURIComponent(id)}/messages`, payload),
  /** Mark as read. `POST /conversations/:id/read`. */
  markRead: (id: string) =>
    api.post<{ ok: boolean; unreadCount: number }>(`/conversations/${encodeURIComponent(id)}/read`),
}

export const shipsApi = {
  /** Filters are passed straight to axios; `undefined` keys are left unset. */
  list: (filters: ShipFilters = {}) => api.get<ListingResponse<Ship>>('/ships', { params: filters }),
  get: (id: string) => api.get<Ship>(`/ships/${encodeURIComponent(id)}`),
  matches: (id: string, refresh = false) =>
    api.get<ShipMatch[]>(`/ships/${encodeURIComponent(id)}/matches`, {
      params: refresh ? { refresh: '1' } : undefined,
    }),
  create: (payload: CreateShipPayload) => api.post<Ship>('/ships', payload),
  update: (id: string, patch: UpdateShipPayload) =>
    api.patch<Ship>(`/ships/${encodeURIComponent(id)}`, patch),
  cancel: (id: string) => api.delete<Ship>(`/ships/${encodeURIComponent(id)}`),
}
