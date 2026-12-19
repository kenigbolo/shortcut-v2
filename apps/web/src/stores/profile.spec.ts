import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { AxiosResponse } from 'axios'
import { usersApi } from '@/api/client'
import { useProfileStore } from '@/stores/profile'
import type { Me } from '@/types/api'

vi.mock('@/api/client', () => ({
  authApi: {
    register: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
  },
  usersApi: {
    me: vi.fn(),
    updateProfile: vi.fn(),
  },
  portsApi: {
    list: vi.fn(),
  },
  setUnauthorizedHandler: vi.fn(),
}))

function response<T>(data: T): AxiosResponse<T> {
  return { data } as AxiosResponse<T>
}

const me: Me = {
  id: 'user-1',
  email: 'ada@example.com',
  username: 'ada',
  role: 'SHIP_OWNER',
  verified: true,
  profile: {
    firstName: 'Ada',
    lastName: 'Lovelace',
    phone: '+351 900 000 000',
    country: 'PT',
    company: 'Analytical Engines',
    companyName: 'Analytical Engines Lda',
    companyAddress: 'Rua das Flores 1, Lisbon',
  },
  cargoProfile: null,
  shipProfile: null,
  brokerProfile: null,
  rating: { average: null, count: 0 },
}

describe('profile store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('loads the signed-in user profile', async () => {
    vi.mocked(usersApi.me).mockResolvedValue(response(me))
    const profile = useProfileStore()

    const ok = await profile.fetchMe()

    expect(ok).toBe(true)
    expect(usersApi.me).toHaveBeenCalledTimes(1)
    expect(profile.me?.profile?.companyName).toBe('Analytical Engines Lda')
    expect(profile.loading).toBe(false)
    expect(profile.error).toBeNull()
  })

  it('sets an error when loading the profile fails', async () => {
    vi.mocked(usersApi.me).mockRejectedValue(new Error('Could not load profile'))
    const profile = useProfileStore()

    const ok = await profile.fetchMe()

    expect(ok).toBe(false)
    expect(profile.error).toBe('Could not load profile')
    expect(profile.me).toBeNull()
    expect(profile.loading).toBe(false)
  })

  it('updates the profile and replaces the local user on success', async () => {
    const updated: Me = {
      ...me,
      profile: { ...me.profile!, firstName: 'Augusta' },
    }
    vi.mocked(usersApi.updateProfile).mockResolvedValue(response(updated))
    const profile = useProfileStore()

    const ok = await profile.updateProfile({ firstName: 'Augusta' })

    expect(ok).toBe(true)
    expect(usersApi.updateProfile).toHaveBeenCalledWith({ firstName: 'Augusta' })
    expect(profile.me?.profile?.firstName).toBe('Augusta')
    expect(profile.saving).toBe(false)
    expect(profile.error).toBeNull()
  })

  it('keeps the current profile and reports errors when saving fails', async () => {
    vi.mocked(usersApi.updateProfile).mockRejectedValue(new Error('Company name is too long'))
    const profile = useProfileStore()
    profile.me = me

    const ok = await profile.updateProfile({ companyName: 'A very long company name' })

    expect(ok).toBe(false)
    expect(profile.me?.profile?.companyName).toBe('Analytical Engines Lda')
    expect(profile.error).toBe('Company name is too long')
    expect(profile.saving).toBe(false)
  })

  it('drops a stale profile when loading fails', async () => {
    vi.mocked(usersApi.me).mockRejectedValue(new Error('Could not load profile'))
    const profile = useProfileStore()
    profile.me = me

    const ok = await profile.fetchMe()

    expect(ok).toBe(false)
    // A failed load must never leave the profile of another account on screen.
    expect(profile.me).toBeNull()
    expect(profile.error).toBe('Could not load profile')
  })

  it('hydrates the store with an already loaded payload', () => {
    const profile = useProfileStore()

    profile.hydrate(me)

    expect(profile.me?.id).toBe('user-1')
    expect(profile.loading).toBe(false)
    expect(profile.error).toBeNull()
  })

  it('clears every trace of the signed-in user', () => {
    const profile = useProfileStore()
    profile.me = me
    profile.error = 'boom'

    profile.clear()

    expect(profile.me).toBeNull()
    expect(profile.error).toBeNull()
  })
})
