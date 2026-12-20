export const SIGNUP_ROLES = ['CARGO_OWNER', 'SHIP_OWNER', 'BROKER'] as const

export type Role = (typeof SIGNUP_ROLES)[number]

/** Roles the API can return, including accounts that are not self-service. */
export type AccountRole = Role | 'ADMIN'

export const ROLE_LABELS: Record<AccountRole, string> = {
  CARGO_OWNER: 'Cargo owner',
  SHIP_OWNER: 'Ship owner',
  BROKER: 'Broker / forwarder',
  ADMIN: 'Administrator',
}

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  CARGO_OWNER: 'I have cargo that needs to move.',
  SHIP_OWNER: 'I have vessel capacity to fill.',
  BROKER: 'I match cargo and capacity for clients.',
}

export interface AuthUser {
  id: string
  email: string
  username: string
  role: AccountRole
  verified: boolean
  createdAt?: string
  updatedAt?: string
}

export interface Profile {
  id?: string
  userId?: string
  firstName: string
  lastName: string
  phone?: string | null
  country?: string | null
  company?: string | null
  companyName?: string | null
  companyAddress?: string | null
}

export interface RatingAggregate {
  average: number | null
  count: number
}

export interface Me extends AuthUser {
  profile: Profile | null
  cargoProfile: Profile | null
  shipProfile: Profile | null
  brokerProfile: Profile | null
  rating: RatingAggregate
}

export interface PublicUser {
  username: string
  role: AccountRole
  verified: boolean
  profile: Pick<Profile, 'firstName' | 'lastName' | 'country' | 'company'> & {
    companyName?: string | null
  } | null
  rating: RatingAggregate
}

export interface Port {
  id: string
  name: string
  country: string
  lat: number
  lon: number
}

export interface RegisterProfilePayload {
  firstName: string
  lastName: string
  phone?: string
  country?: string
  company?: string
  companyName?: string
  companyAddress?: string
}

export interface RegisterPayload {
  email: string
  username: string
  password: string
  role: Role
  profile?: RegisterProfilePayload
}

export interface LoginPayload {
  email: string
  password: string
}

export interface ProfilePatch {
  firstName?: string
  lastName?: string
  phone?: string
  country?: string
  company?: string
  companyName?: string
  companyAddress?: string
}

export interface PortsQuery {
  page?: number
  limit?: number
}

export const CARGO_TYPES = ['BULK', 'GENERAL_CARGO', 'CONTAINER', 'LIQUID', 'OTHER'] as const
export type CargoType = (typeof CARGO_TYPES)[number]

export const SHIP_TYPES = ['BULK_CARRIER', 'GENERAL_CARGO', 'CONTAINER', 'TANKER', 'OTHER'] as const
export type ShipType = (typeof SHIP_TYPES)[number]

export const LISTING_STATUSES = ['OPEN', 'CLOSED', 'CANCELLED'] as const
export type CargoStatus = (typeof LISTING_STATUSES)[number]
export type ShipStatus = (typeof LISTING_STATUSES)[number]

/** Ports embedded in cargo/ship responses carry only the API's `portSelect` fields. */
export type ListingPort = Pick<Port, 'id' | 'name' | 'country'>

/** Present on detail responses only; `ownerId` is always available. */
export interface ListingOwner {
  id: string
  username: string
}

export interface ListingResponse<T> {
  data: T[]
  total: number
  page: number
  limit: number
}

export interface Cargo {
  id: string
  ownerId: string
  weight: string
  volume: string | null
  density: string | null
  type: CargoType
  presentPort: ListingPort
  destinationPort: ListingPort
  /** ISO 8601 string (JSON transport of the API's DateTime). */
  arrivalDate: string
  status: CargoStatus
  description: string | null
  createdAt: string
  updatedAt: string
  owner?: ListingOwner
  /** Auction for this listing; null for legacy listings without one. */
  auction: AuctionSummary | null
}

export interface Ship {
  id: string
  ownerId: string
  grossTonne: string
  deadWeight: string
  imo: string | null
  type: ShipType
  presentPort: ListingPort
  destinationPort: ListingPort | null
  /** ISO 8601 string (JSON transport of the API's DateTime). */
  departureDate: string
  availableSpace: string
  price: string | null
  status: ShipStatus
  createdAt: string
  updatedAt: string
  owner?: ListingOwner
  /** Auction for this listing; null for legacy listings without one. */
  auction: AuctionSummary | null
}

/** Decimals and dates travel as strings; class-validator expects decimal strings. */
export interface CreateCargoPayload {
  weight: string
  volume?: string
  density?: string
  type: CargoType
  presentPortId: string
  destinationPortId: string
  arrivalDate: string
  description?: string
}

export interface CreateShipPayload {
  grossTonne: string
  deadWeight: string
  imo?: string
  type: ShipType
  presentPortId: string
  destinationPortId?: string
  departureDate: string
  availableSpace: string
  price?: string
}

/* ------------------------------------------------------------------ */
/* Bidding: auctions, bids, deals                                      */
/* ------------------------------------------------------------------ */

export type AuctionStatus = 'OPEN' | 'CLOSED' | 'CANCELLED'
export type BidStatus = 'ACTIVE' | 'WITHDRAWN' | 'EXPIRED'
export type DealStatus = 'PROPOSED' | 'ACCEPTED' | 'COMPLETED' | 'CANCELLED'

/** Which listing kind an auction/bid/deal sits on. */
export type ListingKind = 'cargo' | 'ship'

/** Winner of a closed auction; only non-null after close. `price` is a string. */
export interface AuctionWinner {
  bidderId: string
  username: string
  price: string
}

/**
 * Auction view. `endsAt` is an ISO string. Public summaries omit `bids`/`ownBid`;
 * `bids` is only present for the listing owner, `ownBid` only for the caller's own bid.
 */
export interface AuctionSummary {
  id: string
  status: AuctionStatus
  endsAt: string
  bidCount: number
  winner: AuctionWinner | null
  /** Only included for the listing owner. */
  bids?: BidView[]
  /** Only included when the viewer has a bid on this auction. */
  ownBid?: BidView | null
}

/** Privacy-safe view of a bid. `price` is a string; `createdAt` is ISO. */
export interface BidView {
  id: string
  bidderId: string
  price: string
  note: string | null
  status: BidStatus
  createdAt: string
}

/** Summary of the listing a bid sits on. */
export interface BidListingSummary {
  id: string
  kind: ListingKind
  from: string | null
  to: string | null
  /** ISO 8601 string. */
  date: string
}

/** A bid in `GET /bids/mine`, with listing summary and deal info. */
export interface BidMineItem extends BidView {
  auctionId: string
  listing: BidListingSummary
  deal: { id: string; status: DealStatus } | null
}

/** Payload for `POST /auctions/:id/bids`. `price` is a positive decimal string. */
export interface PlaceBidPayload {
  price: string
  note?: string
}

/** Payload for `PATCH /bids/:id`. */
export interface UpdateBidPayload {
  price?: string
  note?: string
}

/** Summary of the listing a deal sits on. */
export interface DealListingSummary {
  id: string
  kind: ListingKind
  from: string | null
  to: string | null
  /** ISO 8601 string. */
  date: string
}

export interface RatingView {
  id: string
  dealId: string
  raterId: string
  rateeId: string
  score: number
  comment: string | null
  createdAt: string
}

export interface CreateRatingPayload {
  score: number
  comment?: string
}

/** Deal view: Prisma fields as strings/ISO dates plus `listing`. `price` is a string. */
export interface DealView {
  id: string
  auctionId: string
  cargoId: string | null
  shipId: string | null
  buyerId: string
  sellerId: string
  price: string
  status: DealStatus
  rejectReason: string | null
  acceptBy: string
  completedAt: string | null
  createdAt: string
  updatedAt: string
  listing: DealListingSummary
  myRating: Pick<RatingView, 'id' | 'score' | 'comment' | 'createdAt'> | null
  canRate: boolean
}

/** Nulls are accepted so owners can clear optional fields on PATCH. */
export interface UpdateCargoPayload {
  weight?: string
  volume?: string | null
  density?: string | null
  type?: CargoType
  presentPortId?: string
  destinationPortId?: string
  arrivalDate?: string
  description?: string | null
  status?: CargoStatus
}

export interface UpdateShipPayload {
  grossTonne?: string
  deadWeight?: string
  imo?: string | null
  type?: ShipType
  presentPortId?: string
  destinationPortId?: string | null
  departureDate?: string
  availableSpace?: string
  price?: string | null
  status?: ShipStatus
}

export interface CargoFilters {
  presentPort?: string
  destinationPort?: string
  type?: CargoType
  minWeight?: string
  maxWeight?: string
  fromDate?: string
  toDate?: string
  status?: CargoStatus
  /** `me` restricts results to the signed-in owner and requires the auth cookie. */
  owner?: 'me'
  page?: number
  limit?: number
}

export interface ShipFilters {
  presentPort?: string
  destinationPort?: string
  type?: ShipType
  minSpace?: string
  maxSpace?: string
  fromDate?: string
  toDate?: string
  status?: ShipStatus
  /** `me` restricts results to the signed-in owner and requires the auth cookie. */
  owner?: 'me'
  page?: number
  limit?: number
}

/* ------------------------------------------------------------------ */
/* Optimizer: match recommendations                                    */
/* ------------------------------------------------------------------ */

export interface MatchScoreView {
  utilizationPct: number | null
  ballastNm: number | null
  co2KgPerTonneMile: number | null
  suggestedSpeedKnots: number | null
  confidence: number | null
  explanation: string | null
  /** ISO 8601 string (JSON transport of the API's DateTime). */
  computedAt: string | null
}

export interface CargoMatch {
  ship: Ship
  score: MatchScoreView | null
}

export interface ShipMatch {
  cargo: Cargo
  score: MatchScoreView | null
}

/* ------------------------------------------------------------------ */
/* Messaging: conversations and messages                               */
/* ------------------------------------------------------------------ */

export interface UserSummary {
  id: string
  username: string
  role: Role
}

export interface MessageView {
  id: string
  conversationId: string
  senderId: string
  body: string
  createdAt: string
  readAt: string | null
}

export interface ConversationView {
  id: string
  dealId: string | null
  otherUser: UserSummary
  lastMessage: { body: string; senderId: string; createdAt: string } | null
  unreadCount: number
  lastMessageAt: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateConversationPayload {
  userId: string
  dealId?: string
}

export interface CreateMessagePayload {
  body: string
}
