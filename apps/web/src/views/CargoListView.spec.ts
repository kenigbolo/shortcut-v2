import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { AxiosResponse } from 'axios'
import { cargosApi, portsApi } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import CargoListView from '@/views/CargoListView.vue'
import type { Cargo, ListingResponse, Me, Port } from '@/types/api'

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

const cargo: Cargo = {
  id: 'cargo-1',
  ownerId: 'user-1',
  weight: '120.500',
  volume: null,
  density: null,
  type: 'BULK',
  presentPort: { id: 'port-1', name: 'Lisbon', country: 'PT' },
  destinationPort: { id: 'port-2', name: 'Rotterdam', country: 'NL' },
  arrivalDate: '2026-12-10T00:00:00.000Z',
  status: 'OPEN',
  description: null,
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
  role: 'CARGO_OWNER',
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

function listing(data: Cargo[], total = data.length, page = 1, limit = 20): ListingResponse<Cargo> {
  return { data, total, page, limit }
}

async function render(role: Me['role'] | null = null) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/cargos', name: 'cargo-list', component: CargoListView },
      { path: '/cargos/new', name: 'cargo-create', component: { template: '<div />' } },
      { path: '/cargos/:id', name: 'cargo-detail', component: { template: '<div />' } },
    ],
  })
  await router.push('/cargos')
  await router.isReady()

  const pinia = createPinia()
  setActivePinia(pinia)
  if (role) {
    useAuthStore(pinia).user = { ...owner, role }
  }

  const wrapper = mount(CargoListView, { global: { plugins: [router, pinia] } })
  await flushPromises()
  return { wrapper, router }
}

describe('cargo list view', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(portsApi.list).mockResolvedValue(response(ports))
  })

  it('renders returned listings with open-by-default filters', async () => {
    vi.mocked(cargosApi.list).mockResolvedValue(response(listing([cargo])))

    const { wrapper } = await render()

    expect(cargosApi.list).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'OPEN', page: 1, limit: 20 }),
    )
    expect(wrapper.find('a[href="/cargos/cargo-1"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Lisbon')
    expect(wrapper.text()).toContain('Score pending')
  })

  it('only offers Post cargo to cargo owners', async () => {
    vi.mocked(cargosApi.list).mockResolvedValue(response(listing([])))

    const anonymous = await render(null)
    expect(anonymous.wrapper.find('a[href="/cargos/new"]').exists()).toBe(false)

    anonymous.wrapper.unmount()
    const ownerView = await render('CARGO_OWNER')
    expect(ownerView.wrapper.find('a[href="/cargos/new"]').exists()).toBe(true)
  })

  it('pages through the result envelope', async () => {
    vi.mocked(cargosApi.list).mockResolvedValue(response(listing([cargo], 45)))

    const { wrapper } = await render()
    expect(wrapper.text()).toContain('Page 1 of 3')

    const next = wrapper.findAll('button').find((button) => button.text().includes('Next'))
    expect(next).toBeDefined()
    await next!.trigger('click')
    await flushPromises()

    expect(cargosApi.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2, limit: 20 }),
    )
    expect(wrapper.text()).toContain('Page 2 of 3')
  })

  it('shows an empty state when nothing matches', async () => {
    vi.mocked(cargosApi.list).mockResolvedValue(response(listing([])))

    const { wrapper } = await render()

    expect(wrapper.text()).toContain('No cargo listings')
    expect(wrapper.find('a[href="/cargos/cargo-1"]').exists()).toBe(false)
  })

  it('shows skeletons while the first page is loading', async () => {
    let settle!: (value: AxiosResponse<ListingResponse<Cargo>>) => void
    vi.mocked(cargosApi.list).mockReturnValue(
      new Promise<AxiosResponse<ListingResponse<Cargo>>>((resolve) => {
        settle = resolve
      }),
    )

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/cargos', name: 'cargo-list', component: CargoListView }],
    })
    await router.push('/cargos')
    await router.isReady()
    const pinia = createPinia()
    setActivePinia(pinia)
    const wrapper = mount(CargoListView, {
      global: { plugins: [router, pinia] },
    })
    await flushPromises()

    expect(wrapper.findAll('[aria-hidden="true"].skeleton').length).toBeGreaterThan(0)
    expect(wrapper.find('[role="status"]').text()).toContain('Loading cargo listings')

    settle(response(listing([cargo])))
    await flushPromises()
    expect(wrapper.find('a[href="/cargos/cargo-1"]').exists()).toBe(true)
  })
})
