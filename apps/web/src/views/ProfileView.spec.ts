import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter, RouterView, type Router } from 'vue-router'
import type { AxiosResponse } from 'axios'
import { usersApi } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'
import ProfileView from '@/views/ProfileView.vue'
import type { Me, Profile, Role } from '@/types/api'

vi.mock('@/api/client', () => ({
  authApi: {
    register: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
  },
  usersApi: {
    me: vi.fn(),
    updateProfile: vi.fn(),
    publicProfile: vi.fn(),
  },
  portsApi: {
    list: vi.fn(),
  },
  setUnauthorizedHandler: vi.fn(),
}))

function response<T>(data: T): AxiosResponse<T> {
  return { data } as AxiosResponse<T>
}

const shipProfile: Profile = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  phone: '+351900000000',
  country: 'Portugal',
  company: 'Analytical Engines',
  companyName: 'Analytical Engines Lda',
  companyAddress: 'Rua das Flores 1, Lisbon',
}

function makeMe(role: Role, profile: Profile | null, id = 'user-1'): Me {
  return {
    id,
    email: 'ada@example.com',
    username: 'ada',
    role,
    verified: true,
    createdAt: '2026-01-15T10:00:00.000Z',
    profile,
    cargoProfile: null,
    shipProfile: null,
    brokerProfile: null,
  }
}

async function renderProfile(
  pinia: Pinia,
  user: Me,
  stored: Me | null = user,
): Promise<{ wrapper: ReturnType<typeof mount>; router: Router }> {
  const auth = useAuthStore(pinia)
  auth.user = user
  auth.hydrated = true
  auth.sessionChecked = true

  const profile = useProfileStore(pinia)
  if (stored) profile.hydrate(stored)

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/profile', name: 'profile', component: ProfileView },
      { path: '/u/:id', name: 'public-profile', component: { template: '<div />' } },
    ],
  })
  await router.push('/profile')
  await router.isReady()

  const wrapper = mount(
    { components: { RouterView }, template: '<RouterView />' },
    { global: { plugins: [router, pinia] } },
  )
  await flushPromises()
  return { wrapper, router }
}

async function submit(wrapper: ReturnType<typeof mount>): Promise<void> {
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

function submitButton(wrapper: ReturnType<typeof mount>) {
  return wrapper.find('button[type="submit"]')
}

describe('profile view', () => {
  let pinia: Pinia

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
    vi.clearAllMocks()
  })

  it('blocks saving while a required field is empty', async () => {
    const user = makeMe('SHIP_OWNER', shipProfile)
    const { wrapper } = await renderProfile(pinia, user)

    await wrapper.find('#profile-first-name').setValue('')
    await submit(wrapper)

    expect(usersApi.updateProfile).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('First name is required.')
  })

  it('tracks dirty state and returns to clean after a reset', async () => {
    const user = makeMe('SHIP_OWNER', shipProfile)
    const { wrapper } = await renderProfile(pinia, user)

    expect(submitButton(wrapper).attributes('disabled')).toBeDefined()

    await wrapper.find('#profile-first-name').setValue('Augusta')
    expect(wrapper.text()).toContain('Unsaved changes')
    expect(submitButton(wrapper).attributes('disabled')).toBeUndefined()

    const reset = wrapper.findAll('button').find((button) => button.text() === 'Reset')
    expect(reset).toBeDefined()
    await reset!.trigger('click')

    expect((wrapper.find('#profile-first-name').element as HTMLInputElement).value).toBe('Ada')
    expect(wrapper.text()).not.toContain('Unsaved changes')
    expect(submitButton(wrapper).attributes('disabled')).toBeDefined()
  })

  it('shows the completeness meter and celebrates a complete profile', async () => {
    const user = makeMe('SHIP_OWNER', shipProfile)
    const { wrapper } = await renderProfile(pinia, user)

    const meter = wrapper.find('[role="progressbar"]')
    expect(meter.attributes('aria-valuenow')).toBe('100')
    expect(meter.attributes('aria-valuetext')).toContain('100% complete')
    expect(wrapper.text()).toContain('Complete profile')
  })

  it('lists what is missing for an incomplete profile', async () => {
    const user = makeMe('CARGO_OWNER', {
      firstName: 'Grace',
      lastName: 'Hopper',
      phone: null,
      country: null,
      company: 'US Navy',
    })
    const { wrapper } = await renderProfile(pinia, user)

    expect(wrapper.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('50')
    expect(wrapper.text()).toContain('Add country and phone to complete your profile.')
  })

  it('sends the ship owner company fields in the PATCH payload', async () => {
    const user = makeMe('SHIP_OWNER', shipProfile)
    const updated = makeMe('SHIP_OWNER', { ...shipProfile, firstName: 'Augusta' })
    vi.mocked(usersApi.updateProfile).mockResolvedValue(response(updated))
    const { wrapper } = await renderProfile(pinia, user)

    await wrapper.find('#profile-first-name').setValue('Augusta')
    await submit(wrapper)

    expect(usersApi.updateProfile).toHaveBeenCalledWith({
      firstName: 'Augusta',
      lastName: 'Lovelace',
      // The stored raw value is kept when the number itself was not edited.
      phone: '+351900000000',
      country: 'Portugal',
      company: 'Analytical Engines',
      companyName: 'Analytical Engines Lda',
      companyAddress: 'Rua das Flores 1, Lisbon',
    })
  })

  it('never sends company fields the API rejects for a broker', async () => {
    const broker = makeMe('BROKER', {
      firstName: 'Marta',
      lastName: 'Silva',
      phone: '+351 912 345 678',
      country: 'Portugal',
      company: 'Silva Chartering',
    })
    const updated = makeMe('BROKER', {
      ...broker.profile!,
      firstName: 'Marta',
      lastName: 'Sousa',
    })
    vi.mocked(usersApi.updateProfile).mockResolvedValue(response(updated))
    const { wrapper } = await renderProfile(pinia, broker)

    await wrapper.find('#profile-last-name').setValue('Sousa')
    await submit(wrapper)

    const payload = vi.mocked(usersApi.updateProfile).mock.calls[0][0]
    expect(payload).not.toHaveProperty('companyName')
    expect(payload).not.toHaveProperty('companyAddress')
  })

  it('announces a successful save once and shows the saved values', async () => {
    const user = makeMe('SHIP_OWNER', shipProfile)
    const updated = makeMe('SHIP_OWNER', { ...shipProfile, firstName: 'Augusta' })
    vi.mocked(usersApi.updateProfile).mockResolvedValue(response(updated))
    const { wrapper } = await renderProfile(pinia, user)

    await wrapper.find('#profile-first-name').setValue('Augusta')
    await submit(wrapper)

    const status = wrapper.find('[role="status"]')
    expect(status.exists()).toBe(true)
    expect(status.text()).toContain('Profile updated.')
    expect(wrapper.text()).toContain('Augusta Lovelace')
    expect(wrapper.text()).not.toContain('Unsaved changes')
  })

  it('never renders a profile that belongs to another account', async () => {
    const own = makeMe('SHIP_OWNER', shipProfile)
    const other = makeMe(
      'SHIP_OWNER',
      {
        firstName: 'Ingrid',
        lastName: 'Berg',
        country: 'Norway',
        company: 'North Sea Shipping',
      },
      'user-2',
    )
    const { wrapper } = await renderProfile(pinia, own, other)

    expect(wrapper.text()).not.toContain('Ingrid')
    expect(wrapper.text()).not.toContain('North Sea Shipping')
    expect(wrapper.text()).toContain('Ada Lovelace')
  })

  it('links to the public counterparty view of this user', async () => {
    const user = makeMe('SHIP_OWNER', shipProfile)
    const { wrapper } = await renderProfile(pinia, user)

    const link = wrapper.find('a[href="/u/user-1"]')
    expect(link.exists()).toBe(true)
    expect(link.text()).toContain('View public profile')
  })

  it('searches the country list and keeps a legacy value selectable', async () => {
    const user = makeMe('CARGO_OWNER', {
      firstName: 'Grace',
      lastName: 'Hopper',
      country: 'Iceland',
      company: 'US Navy',
    })
    const updated = makeMe('CARGO_OWNER', { ...user.profile!, country: 'Norway' })
    vi.mocked(usersApi.updateProfile).mockResolvedValue(response(updated))
    const { wrapper } = await renderProfile(pinia, user)

    expect(wrapper.find('#profile-country').text()).toContain('Iceland')

    await wrapper.find('#profile-country').trigger('click')
    expect(wrapper.text()).toContain('Iceland')

    const search = wrapper.find('input[type="search"]')
    await search.setValue('norw')
    expect(wrapper.find('[role="listbox"]').text()).toContain('Norway')
    expect(wrapper.find('[role="listbox"]').text()).not.toContain('Portugal')

    const option = wrapper
      .findAll('[role="option"]')
      .find((item) => item.text() === 'Norway')
    expect(option).toBeDefined()
    await option!.trigger('click')

    expect(wrapper.find('#profile-country').text()).toContain('Norway')
    await submit(wrapper)

    expect(vi.mocked(usersApi.updateProfile).mock.calls[0][0].country).toBe('Norway')
  })

  it('groups a phone number on blur without marking the form dirty', async () => {
    const user = makeMe('SHIP_OWNER', shipProfile)
    const { wrapper } = await renderProfile(pinia, user)

    const phone = wrapper.find('#profile-phone')
    expect((phone.element as HTMLInputElement).value).toBe('+351 900 000 000')

    await phone.trigger('blur')

    expect((phone.element as HTMLInputElement).value).toBe('+351 900 000 000')
    expect(wrapper.text()).not.toContain('Unsaved changes')
  })

  it('sends an edited phone number in grouped display form', async () => {
    const user = makeMe('SHIP_OWNER', shipProfile)
    const updated = makeMe('SHIP_OWNER', { ...shipProfile, phone: '+351 912 345 679' })
    vi.mocked(usersApi.updateProfile).mockResolvedValue(response(updated))
    const { wrapper } = await renderProfile(pinia, user)

    const phone = wrapper.find('#profile-phone')
    await phone.setValue('+351912345679')
    await phone.trigger('blur')
    await submit(wrapper)

    expect(vi.mocked(usersApi.updateProfile).mock.calls[0][0].phone).toBe('+351 912 345 679')
  })
})
