import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { AxiosResponse } from 'axios'
import { portsApi, shipsApi } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import ShipListView from '@/views/ShipListView.vue'
import type { ListingResponse, Me, Port, Ship } from '@/types/api'

vi.mock('@/api/client', () => ({
  authApi: { register: vi.fn(), login: vi.fn(), logout: vi.fn() },
  usersApi: { me: vi.fn(), updateProfile: vi.fn(), publicProfile: vi.fn() },
  portsApi: { list: vi.fn() },
  cargosApi: { list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), cancel: vi.fn() },
  shipsApi: { list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), cancel: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}))

const ship: Ship = {
  id: 'ship-1',
  ownerId: 'user-1',
  grossTonne: '25000.000',
  deadWeight: '40000.000',
  imo: null,
  type: 'BULK_CARRIER',
  presentPort: { id: 'port-1', name: 'Lisbon', country: 'PT' },
  destinationPort: { id: 'port-2', name: 'Rotterdam', country: 'NL' },
  departureDate: '2026-12-10T00:00:00.000Z',
  availableSpace: '30000.000',
  price: null,
  status: 'OPEN',
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-20T10:00:00.000Z',
  auction: null,
}

const ports: Port[] = [
  { id: 'port-1', name: 'Lisbon', country: 'PT', lat: 38.7, lon: -9.1 },
  { id: 'port-2', name: 'Rotterdam', country: 'NL', lat: 51.9, lon: 4.5 },
]

const owner: Me = {
  id: 'user-1',
  email: 'ada@example.com',
  username: 'ada',
  role: 'SHIP_OWNER',
  verified: true,
  profile: null,
  cargoProfile: null,
  shipProfile: null,
  brokerProfile: null,
  rating: { average: null, count: 0 },
}

function response<T>(data: T): AxiosResponse<T> {
  return { data } as AxiosResponse<T>
}

function listing(data: Ship[], total = data.length, page = 1, limit = 20): ListingResponse<Ship> {
  return { data, total, page, limit }
}

async function render(role: Me['role'] | null = null) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/ships', name: 'ship-list', component: ShipListView },
      { path: '/ships/new', name: 'ship-create', component: { template: '<div />' } },
      { path: '/ships/:id', name: 'ship-detail', component: { template: '<div />' } },
    ],
  })
  await router.push('/ships')
  await router.isReady()

  const pinia = createPinia()
  setActivePinia(pinia)
  if (role) useAuthStore(pinia).user = { ...owner, role }

  const wrapper = mount(ShipListView, { global: { plugins: [router, pinia] } })
  await flushPromises()
  return { wrapper, router }
}

describe('ship list view', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(portsApi.list).mockResolvedValue(response(ports))
  })

  it('renders returned listings with open-by-default filters', async () => {
    vi.mocked(shipsApi.list).mockResolvedValue(response(listing([ship])))

    const { wrapper } = await render()

    expect(shipsApi.list).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'OPEN', page: 1, limit: 20 }),
    )
    expect(vi.mocked(shipsApi.list).mock.calls[0][0]).not.toHaveProperty('owner')
    expect(wrapper.find('a[href="/ships/ship-1"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Lisbon')
    expect(wrapper.text()).toContain('30000.000 t')
    expect(wrapper.text()).toContain('Score pending')
  })

  it('only offers Post capacity to ship owners', async () => {
    vi.mocked(shipsApi.list).mockResolvedValue(response(listing([])))

    const anonymous = await render(null)
    expect(anonymous.wrapper.find('a[href="/ships/new"]').exists()).toBe(false)
    anonymous.wrapper.unmount()

    const cargoOwner = await render('CARGO_OWNER')
    expect(cargoOwner.wrapper.find('a[href="/ships/new"]').exists()).toBe(false)
    cargoOwner.wrapper.unmount()

    const shipOwner = await render('SHIP_OWNER')
    expect(shipOwner.wrapper.find('a[href="/ships/new"]').exists()).toBe(true)
  })

  it('pages through the result envelope', async () => {
    vi.mocked(shipsApi.list).mockResolvedValue(response(listing([ship], 45)))

    const { wrapper } = await render()
    expect(wrapper.text()).toContain('Page 1 of 3')

    const next = wrapper.findAll('button').find((button) => button.text().includes('Next'))
    expect(next).toBeDefined()
    await next!.trigger('click')
    await flushPromises()

    expect(shipsApi.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2, limit: 20 }),
    )
    expect(wrapper.text()).toContain('Page 2 of 3')
  })

  it('shows an empty state when nothing matches', async () => {
    vi.mocked(shipsApi.list).mockResolvedValue(response(listing([])))

    const { wrapper } = await render()

    expect(wrapper.text()).toContain('No ship listings')
    expect(wrapper.find('a[href="/ships/ship-1"]').exists()).toBe(false)
  })

  it('shows skeletons while the first page is loading', async () => {
    let settle!: (value: AxiosResponse<ListingResponse<Ship>>) => void
    vi.mocked(shipsApi.list).mockReturnValue(
      new Promise<AxiosResponse<ListingResponse<Ship>>>((resolve) => {
        settle = resolve
      }),
    )

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/ships', name: 'ship-list', component: ShipListView }],
    })
    await router.push('/ships')
    await router.isReady()
    const pinia = createPinia()
    setActivePinia(pinia)
    const wrapper = mount(ShipListView, {
      global: { plugins: [router, pinia] },
    })
    await flushPromises()

    expect(wrapper.findAll('[aria-hidden="true"].skeleton').length).toBeGreaterThan(0)
    expect(wrapper.find('[role="status"]').text()).toContain('Loading ship listings')

    settle(response(listing([ship])))
    await flushPromises()
    expect(wrapper.find('a[href="/ships/ship-1"]').exists()).toBe(true)
  })

  it('searches with space filters while keeping browse mode open-only', async () => {
    vi.mocked(shipsApi.list).mockResolvedValue(response(listing([ship])))

    const { wrapper } = await render('SHIP_OWNER')
    const status = wrapper.find('#ship-filter-status')
    expect((status.element as HTMLSelectElement).disabled).toBe(true)
    expect(status.findAll('option').map((option) => option.text())).toEqual(['Open'])

    await wrapper.find('#ship-filter-min-space').setValue('1000')
    await wrapper.find('#ship-filter-type').setValue('TANKER')
    await wrapper.find('form[role="search"]').trigger('submit')
    await flushPromises()

    expect(shipsApi.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ minSpace: '1000', type: 'TANKER', status: 'OPEN', page: 1 }),
    )
    expect(vi.mocked(shipsApi.list).mock.calls.at(-1)?.[0]?.owner).toBeUndefined()
  })
})
