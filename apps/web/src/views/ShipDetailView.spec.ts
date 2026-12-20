import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import type { AxiosResponse } from 'axios'
import { auctionsApi, bidsApi, shipsApi } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import ShipDetailView from '@/views/ShipDetailView.vue'
import type { Me, Ship } from '@/types/api'

vi.mock('@/api/client', () => ({
  authApi: { register: vi.fn(), login: vi.fn(), logout: vi.fn() },
  usersApi: { me: vi.fn(), updateProfile: vi.fn(), publicProfile: vi.fn() },
  portsApi: { list: vi.fn() },
  cargosApi: { list: vi.fn(), get: vi.fn(), matches: vi.fn(), create: vi.fn(), update: vi.fn(), cancel: vi.fn() },
  shipsApi: { list: vi.fn(), get: vi.fn(), matches: vi.fn(), create: vi.fn(), update: vi.fn(), cancel: vi.fn() },
  auctionsApi: { get: vi.fn(), eventsUrl: vi.fn(() => 'http://localhost/events') },
  bidsApi: { place: vi.fn(), update: vi.fn(), withdraw: vi.fn(), mine: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}))

const ship: Ship = {
  id: 'ship-1',
  ownerId: 'user-1',
  grossTonne: '25000.000',
  deadWeight: '40000.000',
  imo: 'IMO 1234567',
  type: 'BULK_CARRIER',
  presentPort: { id: 'port-1', name: 'Lisbon', country: 'PT' },
  destinationPort: { id: 'port-2', name: 'Rotterdam', country: 'NL' },
  departureDate: '2026-12-10T00:00:00.000Z',
  availableSpace: '30000.000',
  price: '9500.50',
  status: 'OPEN',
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

async function render(id = 'user-1'): Promise<{ wrapper: ReturnType<typeof mount>; router: Router }> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/ships/:id', name: 'ship-detail', component: ShipDetailView },
      { path: '/ships/:id/edit', name: 'ship-edit', component: { template: '<div />' } },
      { path: '/my-listings', name: 'my-listings', component: { template: '<div />' } },
    ],
  })
  await router.push('/ships/ship-1')
  await router.isReady()

  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore(pinia).user = user(id)

  const wrapper = mount(ShipDetailView, { global: { plugins: [router, pinia] } })
  await flushPromises()
  return { wrapper, router }
}

describe('ship detail view', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(shipsApi.get).mockResolvedValue(response(ship))
    vi.mocked(shipsApi.matches).mockResolvedValue(response([]))
    vi.mocked(shipsApi.cancel).mockResolvedValue(response({ ...ship, status: 'CANCELLED' }))
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders the full listing including ports, measures, options and owner', async () => {
    const { wrapper } = await render()

    expect(shipsApi.get).toHaveBeenCalledWith('ship-1')
    expect(wrapper.text()).toContain('Lisbon')
    expect(wrapper.text()).toContain('Rotterdam')
    expect(wrapper.text()).toContain('Bulk carrier')
    expect(wrapper.text()).toContain('25000.000 GT')
    expect(wrapper.text()).toContain('40000.000 t')
    expect(wrapper.text()).toContain('30000.000 t')
    expect(wrapper.text()).toContain('IMO 1234567')
    expect(wrapper.text()).toContain('9500.50')
    expect(wrapper.text()).toContain('@ada')
    expect(wrapper.text()).toContain('OPEN')
    expect(wrapper.text()).toContain('Recommended cargo')
  })

  it('shows an open destination when the listing has no planned port', async () => {
    vi.mocked(shipsApi.get).mockResolvedValue(
      response({ ...ship, destinationPort: null, imo: null, price: null }),
    )
    const { wrapper } = await render()

    expect(wrapper.text()).toContain('Destination open')
    expect(wrapper.text()).toContain('No destination set')
    expect(wrapper.text()).toContain('Not provided')
  })

  it('shows edit and cancel actions only to the owner', async () => {
    const ownerView = await render('user-1')
    expect(ownerView.wrapper.find('a[href="/ships/ship-1/edit"]').exists()).toBe(true)
    expect(
      ownerView.wrapper.findAll('button').some((button) => button.text() === 'Cancel listing'),
    ).toBe(true)

    ownerView.wrapper.unmount()
    const visitor = await render('user-2')
    expect(visitor.wrapper.find('a[href="/ships/ship-1/edit"]').exists()).toBe(false)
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

    expect(router.currentRoute.value.path).toBe('/ships/ship-1')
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

    expect(shipsApi.cancel).not.toHaveBeenCalled()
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
    vi.mocked(shipsApi.get).mockResolvedValue(response({ ...ship, auction }))
    vi.mocked(auctionsApi.get).mockResolvedValue(response(auction))
    vi.mocked(bidsApi.mine).mockResolvedValue(response([]))
    vi.mocked(shipsApi.matches).mockResolvedValue(
      response([
        {
          cargo: {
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
            owner: { id: 'user-1', username: 'ada' },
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
      html.indexOf('Recommended cargo'),
    )
    expect(wrapper.text()).toContain('Score pending')
    vi.unstubAllGlobals()
  })

  it('omits the auction panel when the listing has no auction', async () => {
    const { wrapper } = await render()
    expect(wrapper.find('[data-testid="auction-panel"]').exists()).toBe(false)
  })

  it('loads match recommendations on mount and refreshes on demand', async () => {
    vi.mocked(shipsApi.matches).mockResolvedValue(
      response([
        {
          cargo: {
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
            owner: { id: 'user-1', username: 'ada' },
            auction: null,
          },
          score: null,
        },
      ]),
    )
    const { wrapper } = await render()

    expect(shipsApi.matches).toHaveBeenCalledWith('ship-1', false)
    expect(wrapper.text()).toContain('Recommended cargo')
    expect(wrapper.text()).toContain('Score pending')

    const refresh = wrapper.findAll('button').find((b) => b.text().includes('Refresh'))
    expect(refresh).toBeDefined()
    await refresh!.trigger('click')
    await flushPromises()

    expect(shipsApi.matches).toHaveBeenCalledWith('ship-1', true)
  })

  it('offers a retry when the detail request fails', async () => {
    vi.mocked(shipsApi.get).mockRejectedValue(new Error('Network down'))
    const { wrapper } = await render()

    expect(wrapper.find('[role="alert"]').text()).toContain('Network down')
    const retry = wrapper.findAll('button').find((button) => button.text() === 'Try again')
    expect(retry).toBeDefined()
  })
})
