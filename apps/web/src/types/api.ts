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

export interface Me extends AuthUser {
  profile: Profile | null
  cargoProfile: Profile | null
  shipProfile: Profile | null
  brokerProfile: Profile | null
}

export interface PublicUser {
  username: string
  role: AccountRole
  verified: boolean
  profile: Pick<Profile, 'firstName' | 'lastName' | 'country' | 'company'> & {
    companyName?: string | null
  } | null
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
