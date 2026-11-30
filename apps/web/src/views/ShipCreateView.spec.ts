import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import type { AxiosResponse } from 'axios'
import { portsApi, shipsApi } from '@/api/client'
import ShipCreateView from '@/views/ShipCreateView.vue'
import type { Port, Ship } from '@/types/api'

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

const futureDate = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)

const created: Ship = {
  id: 'ship-1',
  ownerId: 'user-1',
  grossTonne: '25000.000',
  deadWeight: '40000.000',
  imo: 'IMO 1234567',
  type: 'BULK_CARRIER',
  presentPort: ports[0],
  destinationPort: ports[1],
  departureDate: `${futureDate}T00:00:00.000Z`,
  availableSpace: '30000.000',
  price: '9500',
  status: 'OPEN',
  createdAt: '2026-11-29T10:00:00.000Z',
  updatedAt: '2026-11-29T10:00:00.000Z',
  auction: null,
}

function response<T>(data: T): AxiosResponse<T> {
  return { data } as AxiosResponse<T>
}

async function render(): Promise<{ wrapper: ReturnType<typeof mount>; router: Router }> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/ships/new', name: 'ship-create', component: ShipCreateView },
      { path: '/ships/:id', name: 'ship-detail', component: { template: '<div />' } },
    ],
  })
  await router.push('/ships/new')
  await router.isReady()

  const pinia = createPinia()
  setActivePinia(pinia)
  const wrapper = mount(ShipCreateView, { global: { plugins: [router, pinia] } })
  await flushPromises()
  return { wrapper, router }
}

async function submit(wrapper: ReturnType<typeof mount>): Promise<void> {
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

async function choosePort(wrapper: ReturnType<typeof mount>, id: string, name: string) {
  await wrapper.find(`#${id}`).trigger('click')
  await flushPromises()
  const option = wrapper
    .findAll('[role="option"]')
    .find((item) => item.text() === `${name}, ${ports.find((port) => port.name === name)?.country}`)
  expect(option).toBeDefined()
  await option!.trigger('click')
  await flushPromises()
}

async function fillValidForm(wrapper: ReturnType<typeof mount>) {
  await wrapper.find('#ship-gross-tonne').setValue('25000.000')
  await wrapper.find('#ship-dead-weight').setValue('40000.000')
  await wrapper.find('#ship-available-space').setValue('30000.000')
  await wrapper.find('#ship-type').setValue('BULK_CARRIER')
  await wrapper.find('#ship-departure-date').setValue(futureDate)
  await choosePort(wrapper, 'ship-current-port', 'Lisbon')
}

describe('ship create view', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(portsApi.list).mockResolvedValue(response(ports))
    vi.mocked(shipsApi.create).mockResolvedValue(response(created))
  })

  it('blocks an empty form and names every required field', async () => {
    const { wrapper } = await render()
    await submit(wrapper)

    expect(shipsApi.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Gross tonne is required.')
    expect(wrapper.text()).toContain('Dead weight is required.')
    expect(wrapper.text()).toContain('Available space is required.')
    expect(wrapper.text()).toContain('Ship type is required.')
    expect(wrapper.text()).toContain('Current port is required.')
    expect(wrapper.text()).toContain('Departure date is required.')
    expect(wrapper.find('#ship-current-port').attributes('aria-describedby')).toBe(
      'ship-current-port-error',
    )
    expect(wrapper.find('#ship-current-port-error').text()).toContain('Current port is required.')
  })

  it('rejects a departure date in the past', async () => {
    const { wrapper } = await render()
    await fillValidForm(wrapper)
    await wrapper.find('#ship-departure-date').setValue('2020-01-01')
    await submit(wrapper)

    expect(shipsApi.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Departure date must be in the future.')
  })

  it('rejects available space greater than dead weight', async () => {
    const { wrapper } = await render()
    await fillValidForm(wrapper)
    await wrapper.find('#ship-available-space').setValue('40001')
    await submit(wrapper)

    expect(shipsApi.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Available space cannot be greater than dead weight.')
    expect(wrapper.find('#ship-available-space').attributes('aria-invalid')).toBe('true')
  })

  it('rejects non-decimal measures and negative prices', async () => {
    const { wrapper } = await render()
    await fillValidForm(wrapper)
    await wrapper.find('#ship-gross-tonne').setValue('abc')
    await wrapper.find('#ship-dead-weight').setValue('0')
    await wrapper.find('#ship-price').setValue('-5')
    await submit(wrapper)

    expect(shipsApi.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Gross tonne must be greater than 0.')
    expect(wrapper.text()).toContain('Dead weight must be greater than 0.')
    expect(wrapper.text()).toContain('Price must be zero or greater.')
  })

  it('creates the listing with API-shaped strings and opens its detail page', async () => {
    const { wrapper, router } = await render()
    await fillValidForm(wrapper)
    await wrapper.find('#ship-imo').setValue(' IMO 1234567 ')
    await wrapper.find('#ship-price').setValue('9500')
    await choosePort(wrapper, 'ship-destination-port', 'Rotterdam')
    await submit(wrapper)

    expect(shipsApi.create).toHaveBeenCalledWith({
      grossTonne: '25000.000',
      deadWeight: '40000.000',
      availableSpace: '30000.000',
      type: 'BULK_CARRIER',
      presentPortId: 'port-1',
      destinationPortId: 'port-2',
      departureDate: `${futureDate}T00:00:00.000Z`,
      imo: 'IMO 1234567',
      price: '9500',
    })
    expect(router.currentRoute.value.path).toBe('/ships/ship-1')
  })

  it('omits blank optional fields on create', async () => {
    const { wrapper } = await render()
    await fillValidForm(wrapper)
    await submit(wrapper)

    expect(shipsApi.create).toHaveBeenCalledWith({
      grossTonne: '25000.000',
      deadWeight: '40000.000',
      availableSpace: '30000.000',
      type: 'BULK_CARRIER',
      presentPortId: 'port-1',
      departureDate: `${futureDate}T00:00:00.000Z`,
    })
  })

  it('surfaces an API failure without navigating away', async () => {
    vi.mocked(shipsApi.create).mockRejectedValue(new Error('Invalid port'))
    const { wrapper, router } = await render()
    await fillValidForm(wrapper)
    await submit(wrapper)

    expect(wrapper.findAll('[role="alert"]').map((node) => node.text()).join(' ')).toContain(
      'Invalid port',
    )
    expect(router.currentRoute.value.path).toBe('/ships/new')
  })
})
