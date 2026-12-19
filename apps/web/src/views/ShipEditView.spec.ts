import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import type { AxiosResponse } from 'axios'
import { portsApi, shipsApi } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import { useShipStore } from '@/stores/ship'
import ShipEditView from '@/views/ShipEditView.vue'
import type { Me, Port, Ship } from '@/types/api'

vi.mock('@/api/client', () => ({
  authApi: { register: vi.fn(), login: vi.fn(), logout: vi.fn() },
  usersApi: { me: vi.fn(), updateProfile: vi.fn(), publicProfile: vi.fn() },
  portsApi: { list: vi.fn() },
  cargosApi: { list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), cancel: vi.fn() },
  shipsApi: { list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), cancel: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}))

const ports: Port[] = [
  { id: 'port-1', name: 'Lisbon', country: 'PT', lat: 38.7, lon: -9.1 },
  { id: 'port-2', name: 'Rotterdam', country: 'NL', lat: 51.9, lon: 4.5 },
]

const ship: Ship = {
  id: 'ship-1',
  ownerId: 'user-1',
  grossTonne: '25000.000',
  deadWeight: '40000.000',
  imo: 'IMO 1234567',
  type: 'BULK_CARRIER',
  presentPort: ports[0],
  destinationPort: ports[1],
  // PATCH deliberately allows expired listings to be edited.
  departureDate: '2020-12-10T00:00:00.000Z',
  availableSpace: '30000.000',
  price: '9500.50',
  status: 'OPEN',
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
    role: 'SHIP_OWNER',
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
  cached?: Ship
  flush?: boolean
}

async function render(
  id = 'user-1',
  options: RenderOptions = {},
): Promise<{ wrapper: ReturnType<typeof mount>; router: Router; pinia: ReturnType<typeof createPinia> }> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/ships/:id/edit', name: 'ship-edit', component: ShipEditView },
      { path: '/ships/:id', name: 'ship-detail', component: { template: '<div />' } },
      { path: '/my-listings', name: 'my-listings', component: { template: '<div />' } },
    ],
  })
  await router.push('/ships/ship-1/edit')
  await router.isReady()

  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore(pinia).user = user(id)
  if (options.cached) useShipStore(pinia).current = options.cached

  const wrapper = mount(ShipEditView, { global: { plugins: [router, pinia] } })
  if (options.flush !== false) await flushPromises()
  return { wrapper, router, pinia }
}

async function submit(wrapper: ReturnType<typeof mount>): Promise<void> {
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

describe('ship edit view', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(portsApi.list).mockResolvedValue(response(ports))
    vi.mocked(shipsApi.get).mockResolvedValue(response(ship))
    vi.mocked(shipsApi.update).mockResolvedValue(response(ship))
    vi.mocked(shipsApi.cancel).mockResolvedValue(response({ ...ship, status: 'CANCELLED' }))
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('prefills the form from the stored listing', async () => {
    const { wrapper } = await render()

    expect((wrapper.find('#ship-gross-tonne').element as HTMLInputElement).value).toBe('25000.000')
    expect((wrapper.find('#ship-dead-weight').element as HTMLInputElement).value).toBe('40000.000')
    expect((wrapper.find('#ship-available-space').element as HTMLInputElement).value).toBe('30000.000')
    expect((wrapper.find('#ship-type').element as HTMLSelectElement).value).toBe('BULK_CARRIER')
    expect((wrapper.find('#ship-departure-date').element as HTMLInputElement).value).toBe('2020-12-10')
    expect((wrapper.find('#ship-imo').element as HTMLInputElement).value).toBe('IMO 1234567')
    expect((wrapper.find('#ship-price').element as HTMLInputElement).value).toBe('9500.50')
    expect(wrapper.find('#ship-current-port').text()).toContain('Lisbon, PT')
    expect(wrapper.find('#ship-destination-port').text()).toContain('Rotterdam, NL')
  })

  it('waits for the detail fetch before showing an edit form for a cached listing', async () => {
    let resolveGet: (value: AxiosResponse<Ship>) => void = () => {}
    const fetched = new Promise<AxiosResponse<Ship>>((resolve) => {
      resolveGet = resolve
    })
    vi.mocked(shipsApi.get).mockReturnValue(fetched)

    const { wrapper } = await render('user-1', {
      cached: { ...ship, imo: 'IMO 1111111' },
      flush: false,
    })
    await flushPromises()

    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.find('.skeleton').exists()).toBe(true)

    resolveGet(response({ ...ship, imo: 'IMO 7654321' }))
    await flushPromises()

    expect(wrapper.find('form').exists()).toBe(true)
    expect((wrapper.find('#ship-imo').element as HTMLInputElement).value).toBe('IMO 7654321')
    expect((wrapper.find('#ship-gross-tonne').element as HTMLInputElement).value).toBe('25000.000')
  })

  it('does not overwrite edits when the cached listing changes after load', async () => {
    const { wrapper, pinia } = await render()
    await wrapper.find('#ship-imo').setValue('IMO 9999999')

    useShipStore(pinia).current = { ...ship, imo: 'IMO 2222222' }
    await flushPromises()

    expect((wrapper.find('#ship-imo').element as HTMLInputElement).value).toBe('IMO 9999999')
  })

  it('hides edit controls from visitors who do not own the listing', async () => {
    const { wrapper } = await render('user-2')

    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.text()).toContain('only edit your own ship')
    expect(
      wrapper.findAll('button').some((button) => button.text() === 'Cancel listing'),
    ).toBe(false)
  })

  it('updates an expired listing and returns to its detail page', async () => {
    const { wrapper, router } = await render()
    await submit(wrapper)

    expect(shipsApi.update).toHaveBeenCalledWith('ship-1', {
      grossTonne: '25000.000',
      deadWeight: '40000.000',
      availableSpace: '30000.000',
      imo: 'IMO 1234567',
      type: 'BULK_CARRIER',
      presentPortId: 'port-1',
      destinationPortId: 'port-2',
      departureDate: '2020-12-10T00:00:00.000Z',
      price: '9500.50',
    })
    expect(router.currentRoute.value.path).toBe('/ships/ship-1')
  })

  it('clears optional fields with null values', async () => {
    const { wrapper } = await render()
    await wrapper.find('#ship-imo').setValue('')
    await wrapper.find('#ship-price').setValue('')
    await wrapper.find('#ship-destination-port').trigger('click')
    await flushPromises()
    const clear = wrapper.findAll('button').find((button) => button.text() === 'Clear selection')
    expect(clear).toBeDefined()
    await clear!.trigger('click')
    await submit(wrapper)

    expect(shipsApi.update).toHaveBeenCalledWith(
      'ship-1',
      expect.objectContaining({ imo: null, price: null, destinationPortId: null }),
    )
  })

  it('blocks a save that raises available space above dead weight', async () => {
    const { wrapper } = await render()
    await wrapper.find('#ship-available-space').setValue('40001')
    await submit(wrapper)

    expect(shipsApi.update).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Available space cannot be greater than dead weight.')
  })

  it('blocks a save that lowers dead weight below available space', async () => {
    const { wrapper } = await render()
    await wrapper.find('#ship-dead-weight').setValue('20000')
    await submit(wrapper)

    expect(shipsApi.update).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Available space cannot be greater than dead weight.')
  })

  it('restores the saved values when changes are reset', async () => {
    const { wrapper } = await render()
    await wrapper.find('#ship-available-space').setValue('999')
    const reset = wrapper.findAll('button').find((button) => button.text() === 'Reset changes')
    expect(reset).toBeDefined()
    await reset!.trigger('click')

    expect((wrapper.find('#ship-available-space').element as HTMLInputElement).value).toBe(
      '30000.000',
    )
    expect(shipsApi.update).not.toHaveBeenCalled()
  })

  it('associates current-port errors with their control', async () => {
    const { wrapper } = await render()
    await wrapper.find('#ship-current-port').trigger('click')
    await flushPromises()
    const clear = wrapper.findAll('button').find((button) => button.text() === 'Clear selection')
    expect(clear).toBeDefined()
    await clear!.trigger('click')
    await submit(wrapper)

    expect(wrapper.find('#ship-current-port').attributes('aria-describedby')).toBe(
      'ship-current-port-error',
    )
    expect(wrapper.find('#ship-current-port-error').text()).toContain('Current port is required.')
  })

  it('soft-deletes the listing after confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { wrapper, router } = await render()

    const cancel = wrapper.findAll('button').find((button) => button.text() === 'Cancel listing')
    await cancel!.trigger('click')
    await flushPromises()

    expect(shipsApi.cancel).toHaveBeenCalledWith('ship-1')
    expect(router.currentRoute.value.path).toBe('/my-listings')
  })

  it('shows visible feedback when cancelling fails', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(shipsApi.cancel).mockRejectedValue(new Error('Cancel blocked'))
    const { wrapper, router } = await render()

    const cancel = wrapper.findAll('button').find((button) => button.text() === 'Cancel listing')
    await cancel!.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/ships/ship-1/edit')
    expect(wrapper.findAll('[role="alert"]').map((node) => node.text()).join(' ')).toContain(
      'Cancel blocked',
    )
  })

  it('does not cancel the listing when confirmation is declined', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { wrapper } = await render()

    const cancel = wrapper.findAll('button').find((button) => button.text() === 'Cancel listing')
    await cancel!.trigger('click')
    await flushPromises()

    expect(shipsApi.cancel).not.toHaveBeenCalled()
  })
})
