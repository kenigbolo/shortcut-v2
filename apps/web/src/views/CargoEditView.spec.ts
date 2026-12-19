import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import type { AxiosResponse } from 'axios'
import { cargosApi, portsApi } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import { useCargoStore } from '@/stores/cargo'
import CargoEditView from '@/views/CargoEditView.vue'
import type { Cargo, Me, Port } from '@/types/api'

vi.mock('@/api/client', () => ({
  authApi: { register: vi.fn(), login: vi.fn(), logout: vi.fn() },
  usersApi: { me: vi.fn(), updateProfile: vi.fn(), publicProfile: vi.fn() },
  portsApi: { list: vi.fn() },
  cargosApi: {
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    cancel: vi.fn(),
  },
  shipsApi: { list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), cancel: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}))

const ports: Port[] = [
  { id: 'port-1', name: 'Lisbon', country: 'PT', lat: 38.7, lon: -9.1 },
  { id: 'port-2', name: 'Rotterdam', country: 'NL', lat: 51.9, lon: 4.5 },
]

const cargo: Cargo = {
  id: 'cargo-1',
  ownerId: 'user-1',
  weight: '120.500',
  volume: '40.000',
  density: '3.012',
  type: 'GENERAL_CARGO',
  presentPort: ports[0],
  destinationPort: ports[1],
  // PATCH deliberately allows expired listings to be edited.
  arrivalDate: '2020-12-10T00:00:00.000Z',
  status: 'OPEN',
  description: 'Palletised machinery.',
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-20T10:00:00.000Z',
  owner: { id: 'user-1', username: 'ada' },
  auction: null,
}

function user(id: string): Me {
  return {
    id,
    email: `${id}@example.com`,
    username: id,
    role: 'CARGO_OWNER',
    verified: true,
    profile: null,
    cargoProfile: null,
    shipProfile: null,
    brokerProfile: null,
    rating: { average: null, count: 0 },
  }
}

function response<T>(data: T): AxiosResponse<T> {
  return { data } as AxiosResponse<T>
}

interface RenderOptions {
  cached?: Cargo
  flush?: boolean
}

async function render(
  id = 'user-1',
  options: RenderOptions = {},
): Promise<{ wrapper: ReturnType<typeof mount>; router: Router; pinia: ReturnType<typeof createPinia> }> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/cargos/:id/edit', name: 'cargo-edit', component: CargoEditView },
      { path: '/cargos/:id', name: 'cargo-detail', component: { template: '<div />' } },
      { path: '/my-listings', name: 'my-listings', component: { template: '<div />' } },
    ],
  })
  await router.push('/cargos/cargo-1/edit')
  await router.isReady()

  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore(pinia).user = user(id)
  if (options.cached) useCargoStore(pinia).current = options.cached

  const wrapper = mount(CargoEditView, { global: { plugins: [router, pinia] } })
  if (options.flush !== false) await flushPromises()
  return { wrapper, router, pinia }
}

async function submit(wrapper: ReturnType<typeof mount>): Promise<void> {
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

describe('cargo edit view', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(portsApi.list).mockResolvedValue(response(ports))
    vi.mocked(cargosApi.get).mockResolvedValue(response(cargo))
    vi.mocked(cargosApi.update).mockResolvedValue(response(cargo))
    vi.mocked(cargosApi.cancel).mockResolvedValue(response({ ...cargo, status: 'CANCELLED' }))
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('prefills the form from the stored listing', async () => {
    const { wrapper } = await render()

    expect((wrapper.find('#cargo-weight').element as HTMLInputElement).value).toBe('120.500')
    expect((wrapper.find('#cargo-volume').element as HTMLInputElement).value).toBe('40.000')
    expect((wrapper.find('#cargo-type').element as HTMLSelectElement).value).toBe('GENERAL_CARGO')
    expect((wrapper.find('#cargo-arrival-date').element as HTMLInputElement).value).toBe('2020-12-10')
    expect(wrapper.find('#cargo-origin-port').text()).toContain('Lisbon, PT')
    expect(wrapper.find('#cargo-destination-port').text()).toContain('Rotterdam, NL')
  })

  it('waits for the detail fetch before showing an edit form for a cached listing', async () => {
    let resolveGet: (value: AxiosResponse<Cargo>) => void = () => {}
    const fetched = new Promise<AxiosResponse<Cargo>>((resolve) => {
      resolveGet = resolve
    })
    vi.mocked(cargosApi.get).mockReturnValue(fetched)

    const { wrapper } = await render('user-1', {
      cached: { ...cargo, description: 'Cached description.' },
      flush: false,
    })
    await flushPromises()

    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.find('.skeleton').exists()).toBe(true)

    resolveGet(response({ ...cargo, description: 'Fresh from the API.' }))
    await flushPromises()

    expect(wrapper.find('form').exists()).toBe(true)
    expect((wrapper.find('#cargo-description').element as HTMLTextAreaElement).value).toBe(
      'Fresh from the API.',
    )
    expect((wrapper.find('#cargo-weight').element as HTMLInputElement).value).toBe('120.500')
  })

  it('does not overwrite edits when the cached listing changes after load', async () => {
    const { wrapper, pinia } = await render()
    await wrapper.find('#cargo-description').setValue('My durable edit')

    useCargoStore(pinia).current = { ...cargo, description: 'A later fetch result.' }
    await flushPromises()

    expect((wrapper.find('#cargo-description').element as HTMLTextAreaElement).value).toBe(
      'My durable edit',
    )
  })

  it('hides edit controls from visitors who do not own the listing', async () => {
    const { wrapper } = await render('user-2')

    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.text()).toContain('only edit your own cargo')
    expect(
      wrapper.findAll('button').some((button) => button.text() === 'Cancel listing'),
    ).toBe(false)
  })

  it('updates an expired listing and returns to its detail page', async () => {
    const { wrapper, router } = await render()
    await submit(wrapper)

    expect(cargosApi.update).toHaveBeenCalledWith('cargo-1', {
      weight: '120.500',
      volume: '40.000',
      density: '3.012',
      type: 'GENERAL_CARGO',
      presentPortId: 'port-1',
      destinationPortId: 'port-2',
      arrivalDate: '2020-12-10T00:00:00.000Z',
      description: 'Palletised machinery.',
    })
    expect(router.currentRoute.value.path).toBe('/cargos/cargo-1')
  })

  it('clears optional fields with null values', async () => {
    const { wrapper } = await render()
    await wrapper.find('#cargo-volume').setValue('')
    await wrapper.find('#cargo-density').setValue('')
    await wrapper.find('#cargo-description').setValue('')
    await submit(wrapper)

    expect(cargosApi.update).toHaveBeenCalledWith(
      'cargo-1',
      expect.objectContaining({ volume: null, density: null, description: null }),
    )
  })

  it('restores the saved values when changes are reset', async () => {
    const { wrapper } = await render()
    await wrapper.find('#cargo-weight').setValue('999')
    const reset = wrapper.findAll('button').find((button) => button.text() === 'Reset changes')
    expect(reset).toBeDefined()
    await reset!.trigger('click')

    expect((wrapper.find('#cargo-weight').element as HTMLInputElement).value).toBe('120.500')
    expect(cargosApi.update).not.toHaveBeenCalled()
  })

  it('associates port errors with their controls', async () => {
    const { wrapper } = await render()
    await wrapper.find('#cargo-origin-port').trigger('click')
    await flushPromises()
    const clear = wrapper.findAll('button').find((button) => button.text() === 'Clear selection')
    expect(clear).toBeDefined()
    await clear!.trigger('click')
    await submit(wrapper)

    expect(wrapper.find('#cargo-origin-port').attributes('aria-describedby')).toBe(
      'cargo-origin-port-error',
    )
    expect(wrapper.find('#cargo-origin-port-error').text()).toContain('Origin port is required.')
  })

  it('soft-deletes the listing after confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { wrapper, router } = await render()

    const cancel = wrapper.findAll('button').find((button) => button.text() === 'Cancel listing')
    await cancel!.trigger('click')
    await flushPromises()

    expect(cargosApi.cancel).toHaveBeenCalledWith('cargo-1')
    expect(router.currentRoute.value.path).toBe('/my-listings')
  })

  it('does not cancel the listing when confirmation is declined', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { wrapper } = await render()

    const cancel = wrapper.findAll('button').find((button) => button.text() === 'Cancel listing')
    await cancel!.trigger('click')

    expect(cargosApi.cancel).not.toHaveBeenCalled()
  })

  it('blocks a save with an invalid weight', async () => {
    const { wrapper } = await render()
    await wrapper.find('#cargo-weight').setValue('-1')
    await submit(wrapper)

    expect(cargosApi.update).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Weight must be greater than 0.')
  })
})
