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
    rating: { average: null, count: 0 },
  }
}

interface RenderOptions {
  stored?: Me | null
  hydrated?: boolean
  /** Set to false to inspect the very first render, before onMounted resolves. */
  flush?: boolean
}

async function renderProfile(
  pinia: Pinia,
  user: Me,
  options: RenderOptions = {},
): Promise<{ wrapper: ReturnType<typeof mount>; router: Router }> {
  const stored = options.stored === undefined ? user : options.stored

  const auth = useAuthStore(pinia)
  auth.user = user
  auth.hydrated = options.hydrated ?? true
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
  if (options.flush !== false) await flushPromises()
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
      // The untouched phone is omitted so a stored value is never rewritten.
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
    expect(payload).not.toHaveProperty('phone')
  })

  it('does not rewrite a stored null phone when saving unrelated fields', async () => {
    const user = makeMe('CARGO_OWNER', {
      firstName: 'Grace',
      lastName: 'Hopper',
      phone: null,
      country: 'Portugal',
      company: 'US Navy',
    })
    const updated = makeMe('CARGO_OWNER', { ...user.profile!, company: 'US Navy Europe' })
    vi.mocked(usersApi.updateProfile).mockResolvedValue(response(updated))
    const { wrapper } = await renderProfile(pinia, user)

    await wrapper.find('#profile-company').setValue('US Navy Europe')
    await submit(wrapper)

    const payload = vi.mocked(usersApi.updateProfile).mock.calls[0][0]
    expect(payload).not.toHaveProperty('phone')
    expect(payload.company).toBe('US Navy Europe')
  })

  it('announces a successful save exactly once and shows the saved values', async () => {
    const user = makeMe('SHIP_OWNER', shipProfile)
    const updated = makeMe('SHIP_OWNER', { ...shipProfile, firstName: 'Augusta' })
    vi.mocked(usersApi.updateProfile).mockResolvedValue(response(updated))
    const { wrapper } = await renderProfile(pinia, user)

    await wrapper.find('#profile-first-name').setValue('Augusta')
    await submit(wrapper)

    const statuses = wrapper.findAll('[role="status"]')
    expect(statuses).toHaveLength(1)
    expect(statuses[0].text()).toContain('Profile updated.')
    expect(wrapper.text()).toContain('Augusta Lovelace')
    expect(wrapper.text()).not.toContain('Unsaved changes')
  })

  it('shows the API error once when saving fails', async () => {
    const user = makeMe('SHIP_OWNER', shipProfile)
    vi.mocked(usersApi.updateProfile).mockRejectedValue(
      new Error('Company name is too long'),
    )
    const { wrapper } = await renderProfile(pinia, user)

    await wrapper.find('#profile-first-name').setValue('Augusta')
    await submit(wrapper)

    const alerts = wrapper.findAll('[role="alert"]')
    expect(alerts).toHaveLength(1)
    expect(alerts[0].text()).toContain('Company name is too long')
    expect(wrapper.text()).toContain('Unsaved changes')
  })

  it('disables the save button while a save is in flight', async () => {
    const user = makeMe('SHIP_OWNER', shipProfile)
    const updated = makeMe('SHIP_OWNER', { ...shipProfile, firstName: 'Augusta' })
    let settle!: (value: AxiosResponse<Me>) => void
    vi.mocked(usersApi.updateProfile).mockReturnValue(
      new Promise<AxiosResponse<Me>>((resolve) => {
        settle = resolve
      }),
    )
    const { wrapper } = await renderProfile(pinia, user)

    await wrapper.find('#profile-first-name').setValue('Augusta')
    await wrapper.find('form').trigger('submit')

    expect(submitButton(wrapper).attributes('disabled')).toBeDefined()
    expect(submitButton(wrapper).attributes('aria-busy')).toBe('true')

    settle(response(updated))
    await flushPromises()
    expect(submitButton(wrapper).attributes('aria-busy')).toBeUndefined()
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
    vi.mocked(usersApi.me).mockRejectedValue(new Error('offline'))

    // No hydrated auth payload and a failing probe: nothing may overwrite the
    // foreign store entry, so only the identity filter can keep it off screen.
    const { wrapper } = await renderProfile(pinia, own, {
      stored: other,
      hydrated: false,
      flush: false,
    })

    expect(wrapper.text()).not.toContain('Ingrid')
    expect(wrapper.text()).not.toContain('North Sea Shipping')

    await flushPromises()

    expect(wrapper.text()).not.toContain('Ingrid')
    expect(wrapper.text()).not.toContain('North Sea Shipping')
    expect(wrapper.text()).toContain('We could not load your profile.')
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

    const search = wrapper.find('[role="combobox"]')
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

  it('shows rating aggregate on own profile', async () => {
    const user = makeMe('SHIP_OWNER', shipProfile)
    user.rating = { average: 4.5, count: 3 }
    const { wrapper } = await renderProfile(pinia, user)

    expect(wrapper.text()).toContain('4.5 / 5')
    expect(wrapper.text()).toContain('3 ratings')
  })
})
