import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import type { AxiosResponse } from 'axios'
import { cargosApi, portsApi } from '@/api/client'
import CargoCreateView from '@/views/CargoCreateView.vue'
import type { Cargo, Port } from '@/types/api'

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

const created: Cargo = {
  id: 'cargo-1',
  ownerId: 'user-1',
  weight: '120.500',
  volume: '40.000',
  density: '3.012',
  type: 'BULK',
  presentPort: ports[0],
  destinationPort: ports[1],
  arrivalDate: '2030-01-01T00:00:00.000Z',
  status: 'OPEN',
  description: 'Steel coils.',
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
      { path: '/cargos/new', name: 'cargo-create', component: CargoCreateView },
      { path: '/cargos/:id', name: 'cargo-detail', component: { template: '<div />' } },
    ],
  })
  await router.push('/cargos/new')
  await router.isReady()

  const pinia = createPinia()
  setActivePinia(pinia)
  const wrapper = mount(CargoCreateView, { global: { plugins: [router, pinia] } })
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
  await wrapper.find('#cargo-weight').setValue('120.500')
  await wrapper.find('#cargo-volume').setValue('40')
  await wrapper.find('#cargo-density').setValue('3.012')
  await wrapper.find('#cargo-type').setValue('BULK')
  await choosePort(wrapper, 'cargo-origin-port', 'Lisbon')
  await choosePort(wrapper, 'cargo-destination-port', 'Rotterdam')
  await wrapper.find('#cargo-arrival-date').setValue('2030-01-01')
  await wrapper.find('#cargo-description').setValue('Steel coils.')
}

describe('cargo create view', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(portsApi.list).mockResolvedValue(response(ports))
    vi.mocked(cargosApi.create).mockResolvedValue(response(created))
  })

  it('blocks an empty form and names every required field', async () => {
    const { wrapper } = await render()
    await submit(wrapper)

    expect(cargosApi.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Weight is required.')
    expect(wrapper.text()).toContain('Cargo type is required.')
    expect(wrapper.text()).toContain('Origin port is required.')
    expect(wrapper.text()).toContain('Destination port is required.')
    expect(wrapper.text()).toContain('Arrival date is required.')
    expect(wrapper.find('#cargo-origin-port').attributes('aria-describedby')).toBe(
      'cargo-origin-port-error',
    )
    expect(wrapper.find('#cargo-origin-port-error').text()).toContain('Origin port is required.')
    expect(wrapper.find('#cargo-destination-port').attributes('aria-describedby')).toBe(
      'cargo-destination-port-error',
    )
    expect(wrapper.find('#cargo-destination-port-error').text()).toContain(
      'Destination port is required.',
    )
  })

  it('rejects an arrival date in the past', async () => {
    const { wrapper } = await render()
    await fillValidForm(wrapper)
    await wrapper.find('#cargo-arrival-date').setValue('2020-01-01')
    await submit(wrapper)

    expect(cargosApi.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Arrival date must be in the future.')
  })

  it('rejects a weight that is not a decimal string', async () => {
    const { wrapper } = await render()
    await fillValidForm(wrapper)
    await wrapper.find('#cargo-weight').setValue('abc')
    await submit(wrapper)

    expect(cargosApi.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Weight must be greater than 0.')
  })

  it('enforces the API description limit', async () => {
    const { wrapper } = await render()
    await fillValidForm(wrapper)
    await wrapper.find('#cargo-description').setValue('x'.repeat(2001))
    await submit(wrapper)

    expect(cargosApi.create).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Description must be 2000 characters or fewer.')
  })

  it('creates the listing with API-shaped strings and opens its detail page', async () => {
    const { wrapper, router } = await render()
    await fillValidForm(wrapper)
    await submit(wrapper)

    expect(cargosApi.create).toHaveBeenCalledWith({
      weight: '120.500',
      volume: '40',
      density: '3.012',
      type: 'BULK',
      presentPortId: 'port-1',
      destinationPortId: 'port-2',
      arrivalDate: '2030-01-01T00:00:00.000Z',
      description: 'Steel coils.',
    })
    expect(router.currentRoute.value.path).toBe('/cargos/cargo-1')
  })

  it('surfaces an API failure without navigating away', async () => {
    vi.mocked(cargosApi.create).mockRejectedValue(new Error('Invalid port'))
    const { wrapper, router } = await render()
    await fillValidForm(wrapper)
    await submit(wrapper)

    expect(wrapper.findAll('[role="alert"]').map((node) => node.text()).join(' ')).toContain(
      'Invalid port',
    )
    expect(router.currentRoute.value.path).toBe('/cargos/new')
  })
})
