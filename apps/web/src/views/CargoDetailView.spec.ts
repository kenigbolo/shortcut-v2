import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import type { AxiosResponse } from 'axios'
import { auctionsApi, bidsApi, cargosApi } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import CargoDetailView from '@/views/CargoDetailView.vue'
import type { Cargo, Me } from '@/types/api'

vi.mock('@/api/client', () => ({
  authApi: { register: vi.fn(), login: vi.fn(), logout: vi.fn() },
  usersApi: { me: vi.fn(), updateProfile: vi.fn(), publicProfile: vi.fn() },
  portsApi: { list: vi.fn() },
  cargosApi: {
    list: vi.fn(),
    get: vi.fn(),
    matches: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    cancel: vi.fn(),
  },
  shipsApi: { list: vi.fn(), get: vi.fn(), matches: vi.fn(), create: vi.fn(), update: vi.fn(), cancel: vi.fn() },
  auctionsApi: { get: vi.fn(), eventsUrl: vi.fn(() => 'http://localhost/events') },
  bidsApi: { place: vi.fn(), update: vi.fn(), withdraw: vi.fn(), mine: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}))

const cargo: Cargo = {
  id: 'cargo-1',
  ownerId: 'user-1',
  weight: '120.500',
  volume: '40.000',
  density: '3.012',
  type: 'GENERAL_CARGO',
  presentPort: { id: 'port-1', name: 'Lisbon', country: 'PT' },
  destinationPort: { id: 'port-2', name: 'Rotterdam', country: 'NL' },
  arrivalDate: '2026-12-10T00:00:00.000Z',
  status: 'OPEN',
  description: 'Palletised machinery, covered storage required.',
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-21T10:00:00.000Z',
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

async function render(id = 'user-1'): Promise<{ wrapper: ReturnType<typeof mount>; router: Router }> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/cargos/:id', name: 'cargo-detail', component: CargoDetailView },
      { path: '/cargos/:id/edit', name: 'cargo-edit', component: { template: '<div />' } },
      { path: '/my-listings', name: 'my-listings', component: { template: '<div />' } },
    ],
  })
  await router.push('/cargos/cargo-1')
  await router.isReady()

  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore(pinia).user = user(id)

  const wrapper = mount(CargoDetailView, { global: { plugins: [router, pinia] } })
  await flushPromises()
  return { wrapper, router }
}

describe('cargo detail view', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(cargosApi.get).mockResolvedValue(response(cargo))
    vi.mocked(cargosApi.matches).mockResolvedValue(response([]))
    vi.mocked(cargosApi.cancel).mockResolvedValue(response({ ...cargo, status: 'CANCELLED' }))
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders the full listing including ports, measures and owner', async () => {
    const { wrapper } = await render()

    expect(cargosApi.get).toHaveBeenCalledWith('cargo-1')
    expect(wrapper.text()).toContain('Lisbon')
    expect(wrapper.text()).toContain('Rotterdam')
    expect(wrapper.text()).toContain('General cargo')
    expect(wrapper.text()).toContain('120.500 t')
    expect(wrapper.text()).toContain('40.000 m³')
    expect(wrapper.text()).toContain('3.012 kg/m³')
    expect(wrapper.text()).toContain('Palletised machinery')
    expect(wrapper.text()).toContain('@ada')
    expect(wrapper.text()).toContain('OPEN')
    expect(wrapper.text()).toContain('Recommended ships')
  })

  it('shows edit and cancel actions only to the owner', async () => {
    const ownerView = await render('user-1')
    expect(ownerView.wrapper.find('a[href="/cargos/cargo-1/edit"]').exists()).toBe(true)
    expect(
      ownerView.wrapper.findAll('button').some((button) => button.text() === 'Cancel listing'),
    ).toBe(true)

    ownerView.wrapper.unmount()
    const visitor = await render('user-2')
    expect(visitor.wrapper.find('a[href="/cargos/cargo-1/edit"]').exists()).toBe(false)
    expect(
      visitor.wrapper.findAll('button').some((button) => button.text() === 'Cancel listing'),
    ).toBe(false)
  })

  it('soft-deletes the listing after confirmation and returns to my listings', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { wrapper, router } = await render()

    const cancel = wrapper.findAll('button').find((button) => button.text() === 'Cancel listing')
    await cancel!.trigger('click')
    await flushPromises()

    expect(cargosApi.cancel).toHaveBeenCalledWith('cargo-1')
    expect(router.currentRoute.value.path).toBe('/my-listings')
  })

  it('shows visible feedback when cancelling fails', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(cargosApi.cancel).mockRejectedValue(new Error('Cancel blocked'))
    const { wrapper, router } = await render()

    const cancel = wrapper.findAll('button').find((button) => button.text() === 'Cancel listing')
    await cancel!.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/cargos/cargo-1')
    expect(wrapper.findAll('[role="alert"]').map((node) => node.text()).join(' ')).toContain(
      'Cancel blocked',
    )
  })

  it('leaves the listing alone when cancellation is declined', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { wrapper } = await render()

    const cancel = wrapper.findAll('button').find((button) => button.text() === 'Cancel listing')
    await cancel!.trigger('click')
    await flushPromises()

    expect(cargosApi.cancel).not.toHaveBeenCalled()
  })

  it('mounts the auction panel above match recommendations when an auction exists', async () => {
    vi.stubGlobal(
      'EventSource',
      class {
        onmessage = null
        onerror = null
        constructor(_url: string, _init?: EventSourceInit) {}
        close(): void {}
      },
    )
    const auction = {
      id: 'a1',
      status: 'OPEN' as const,
      endsAt: new Date(Date.now() + 600_000).toISOString(),
      bidCount: 0,
      winner: null,
    }
    vi.mocked(cargosApi.get).mockResolvedValue(response({ ...cargo, auction }))
    vi.mocked(auctionsApi.get).mockResolvedValue(response(auction))
    vi.mocked(bidsApi.mine).mockResolvedValue(response([]))
    vi.mocked(cargosApi.matches).mockResolvedValue(
      response([
        {
          ship: {
            id: 'ship-1',
            ownerId: 'user-2',
            grossTonne: '25000.000',
            deadWeight: '40000.000',
            imo: null,
            type: 'BULK_CARRIER',
            presentPort: { id: 'port-1', name: 'Lisbon', country: 'PT' },
            destinationPort: null,
            departureDate: '2026-12-10T00:00:00.000Z',
            availableSpace: '30000.000',
            price: null,
            status: 'OPEN',
            createdAt: '2026-11-20T10:00:00.000Z',
            updatedAt: '2026-11-21T10:00:00.000Z',
            owner: { id: 'user-2', username: 'bob' },
            auction: null,
          },
          score: null,
        },
      ]),
    )

    const { wrapper } = await render()

    const panel = wrapper.find('[data-testid="auction-panel"]')
    expect(panel.exists()).toBe(true)
    const html = wrapper.html()
    expect(html.indexOf('data-testid="auction-panel"')).toBeLessThan(
      html.indexOf('Recommended ships'),
    )
    expect(wrapper.text()).toContain('Score pending')
    vi.unstubAllGlobals()
  })

  it('omits the auction panel when the listing has no auction', async () => {
    const { wrapper } = await render()
    expect(wrapper.find('[data-testid="auction-panel"]').exists()).toBe(false)
  })

  it('loads match recommendations on mount and refreshes on demand', async () => {
    vi.mocked(cargosApi.matches).mockResolvedValue(
      response([
        {
          ship: {
            id: 'ship-1',
            ownerId: 'user-2',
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
            updatedAt: '2026-11-21T10:00:00.000Z',
            owner: { id: 'user-2', username: 'bob' },
            auction: null,
          },
          score: null,
        },
      ]),
    )
    const { wrapper } = await render()

    expect(cargosApi.matches).toHaveBeenCalledWith('cargo-1', false)
    expect(wrapper.text()).toContain('Recommended ships')
    expect(wrapper.text()).toContain('Score pending')

    const refresh = wrapper.findAll('button').find((b) => b.text().includes('Refresh'))
    expect(refresh).toBeDefined()
    await refresh!.trigger('click')
    await flushPromises()

    expect(cargosApi.matches).toHaveBeenCalledWith('cargo-1', true)
  })

  it('offers a retry when the detail request fails', async () => {
    vi.mocked(cargosApi.get).mockRejectedValue(new Error('Network down'))
    const { wrapper } = await render()

    expect(wrapper.find('[role="alert"]').text()).toContain('Network down')
    const retry = wrapper.findAll('button').find((button) => button.text() === 'Try again')
    expect(retry).toBeDefined()
  })
})
