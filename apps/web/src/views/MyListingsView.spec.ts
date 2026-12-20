import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { AxiosResponse } from 'axios'
import { bidsApi, cargosApi, conversationsApi, dealsApi, shipsApi } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import MyListingsView from '@/views/MyListingsView.vue'
import type { BidMineItem, Cargo, DealView, ListingResponse, Me, Ship } from '@/types/api'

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
  bidsApi: { place: vi.fn(), update: vi.fn(), withdraw: vi.fn(), mine: vi.fn() },
  dealsApi: { list: vi.fn(), get: vi.fn(), reject: vi.fn(), complete: vi.fn(), cancel: vi.fn(), rate: vi.fn() },
  conversationsApi: { list: vi.fn(), create: vi.fn(), messages: vi.fn(), send: vi.fn(), markRead: vi.fn() },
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

const ship: Ship = {
  id: 'ship-1',
  ownerId: 'user-1',
  grossTonne: '30000',
  deadWeight: '45000',
  imo: null,
  type: 'BULK_CARRIER',
  presentPort: { id: 'port-1', name: 'Lisbon', country: 'PT' },
  destinationPort: { id: 'port-2', name: 'Rotterdam', country: 'NL' },
  departureDate: '2026-12-05T00:00:00.000Z',
  availableSpace: '12000',
  price: null,
  status: 'CLOSED',
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-20T10:00:00.000Z',
  auction: null,
}

function response<T>(data: T): AxiosResponse<T> {
  return { data } as AxiosResponse<T>
}

function cargoListing(data: Cargo[]): ListingResponse<Cargo> {
  return { data, total: data.length, page: 1, limit: 20 }
}

function shipListing(data: Ship[]): ListingResponse<Ship> {
  return { data, total: data.length, page: 1, limit: 20 }
}

async function render() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/my-listings', name: 'my-listings', component: MyListingsView },
      { path: '/cargos/new', name: 'cargo-create', component: { template: '<div />' } },
      { path: '/cargos/:id', name: 'cargo-detail', component: { template: '<div />' } },
      { path: '/cargos/:id/edit', name: 'cargo-edit', component: { template: '<div />' } },
      { path: '/ships/new', name: 'ship-create', component: { template: '<div />' } },
      { path: '/ships/:id', name: 'ship-detail', component: { template: '<div />' } },
      { path: '/ships/:id/edit', name: 'ship-edit', component: { template: '<div />' } },
      { path: '/inbox/:id', name: 'conversation', component: { template: '<div />' } },
    ],
  })
  await router.push('/my-listings')
  await router.isReady()

  const pinia = createPinia()
  setActivePinia(pinia)
  const wrapper = mount(MyListingsView, { global: { plugins: [router, pinia] } })
  await flushPromises()
  return { wrapper, router }
}

describe('MyListingsView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(cargosApi.list).mockResolvedValue(response(cargoListing([cargo])))
    vi.mocked(shipsApi.list).mockResolvedValue(response(shipListing([ship])))
    vi.mocked(bidsApi.mine).mockResolvedValue(response([]))
    vi.mocked(dealsApi.list).mockResolvedValue(response([]))
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('loads my cargo with owner=me and shows status, edit and cancel', async () => {
    const { wrapper } = await render()

    expect(cargosApi.list).toHaveBeenCalledWith({ owner: 'me' })
    expect(wrapper.text()).toContain('Lisbon')
    expect(wrapper.text()).toContain('Rotterdam')
    expect(wrapper.text()).toContain('OPEN')
    expect(wrapper.find('a[href="/cargos/cargo-1/edit"]').exists()).toBe(true)
    expect(wrapper.findAll('button').some((b) => b.text() === 'Cancel')).toBe(true)
  })

  it('switches to ship tab and fetches my ships', async () => {
    const { wrapper } = await render()

    await wrapper.find('#my-listings-ship-tab').trigger('click')
    await flushPromises()

    expect(shipsApi.list).toHaveBeenCalledWith({ owner: 'me' })
    expect(wrapper.text()).toContain('12000 t available')
    expect(wrapper.text()).toContain('CLOSED')
  })

  it('shows cargo empty state with post CTA', async () => {
    vi.mocked(cargosApi.list).mockResolvedValue(response(cargoListing([])))
    const { wrapper } = await render()

    expect(wrapper.text()).toContain("You haven't posted any cargo yet")
    expect(wrapper.find('a[href="/cargos/new"]').exists()).toBe(true)
  })

  it('shows ship empty state with post CTA', async () => {
    vi.mocked(shipsApi.list).mockResolvedValue(response(shipListing([])))
    const { wrapper } = await render()
    await wrapper.find('#my-listings-ship-tab').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain("You haven't posted any ship capacity yet")
    expect(wrapper.find('a[href="/ships/new"]').exists()).toBe(true)
  })

  it('cancels cargo after confirmation and refreshes list', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(cargosApi.cancel).mockResolvedValue(response({ ...cargo, status: 'CANCELLED' }))
    const { wrapper } = await render()

    const cancel = wrapper.findAll('button').find((b) => b.text() === 'Cancel')
    await cancel!.trigger('click')
    await flushPromises()

    expect(confirm).toHaveBeenCalled()
    expect(cargosApi.cancel).toHaveBeenCalledWith('cargo-1')
    expect(cargosApi.list).toHaveBeenCalledTimes(2)
  })

  it('does not cancel cargo when confirmation is declined', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { wrapper } = await render()

    const cancel = wrapper.findAll('button').find((b) => b.text() === 'Cancel')
    await cancel!.trigger('click')
    await flushPromises()

    expect(confirm).toHaveBeenCalled()
    expect(cargosApi.cancel).not.toHaveBeenCalled()
  })

  it('shows visible feedback when cancel fails', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(cargosApi.cancel).mockRejectedValue(new Error('Cancel blocked'))
    const { wrapper } = await render()

    const cancel = wrapper.findAll('button').find((b) => b.text() === 'Cancel')
    await cancel!.trigger('click')
    await flushPromises()

    expect(wrapper.findAll('[role="alert"]').map((n) => n.text()).join(' ')).toContain(
      'Cancel blocked',
    )
  })

  it('keeps both tab panels mounted and toggles visibility', async () => {
    const { wrapper } = await render()

    const cargoPanel = wrapper.find('#my-listings-cargo-panel')
    const shipPanel = wrapper.find('#my-listings-ship-panel')
    expect(cargoPanel.exists()).toBe(true)
    expect(shipPanel.exists()).toBe(true)
    expect((cargoPanel.element as HTMLElement).hidden).toBe(false)
    expect((shipPanel.element as HTMLElement).hidden).toBe(true)

    await wrapper.find('#my-listings-ship-tab').trigger('click')
    await flushPromises()

    expect((cargoPanel.element as HTMLElement).hidden).toBe(true)
    expect((shipPanel.element as HTMLElement).hidden).toBe(false)
  })

  it('supports keyboard tab switching with arrows and home/end', async () => {
    const { wrapper } = await render()
    const cargoTab = wrapper.find('#my-listings-cargo-tab')
    const shipTab = wrapper.find('#my-listings-ship-tab')

    expect(cargoTab.attributes('tabindex')).toBe('0')
    expect(shipTab.attributes('tabindex')).toBe('-1')

    await cargoTab.trigger('keydown', { key: 'ArrowRight' })
    await flushPromises()
    expect(shipTab.attributes('aria-selected')).toBe('true')
    expect(cargoTab.attributes('aria-selected')).toBe('false')
    expect(shipTab.attributes('tabindex')).toBe('0')

    await shipTab.trigger('keydown', { key: 'Home' })
    await flushPromises()
    expect(cargoTab.attributes('aria-selected')).toBe('true')
    expect(shipTab.attributes('aria-selected')).toBe('false')

    await cargoTab.trigger('keydown', { key: 'End' })
    await flushPromises()
    expect(wrapper.find('#my-listings-deals-tab').attributes('aria-selected')).toBe('true')
  })

  it('renders four workspace tabs', async () => {
    const { wrapper } = await render()

    const tabs = wrapper.findAll('[role="tab"]')
    expect(tabs.map((t) => t.attributes('id'))).toEqual([
      'my-listings-cargo-tab',
      'my-listings-ship-tab',
      'my-listings-bids-tab',
      'my-listings-deals-tab',
    ])
    expect(wrapper.find('#my-listings-bids-panel').attributes('role')).toBe('tabpanel')
    expect(wrapper.find('#my-listings-deals-panel').attributes('role')).toBe('tabpanel')
  })

  it('keeps all four tab labels on one line within a scrollable tablist at 360px', async () => {
    const originalWidth = window.innerWidth
    window.innerWidth = 360
    window.dispatchEvent(new Event('resize'))
    try {
      const { wrapper } = await render()

      const tablist = wrapper.find('[role="tablist"]')
      expect(tablist.classes()).toContain('max-w-full')
      expect(tablist.classes()).toContain('overflow-x-auto')

      const tabs = wrapper.findAll('[role="tab"]')
      expect(tabs.map((tab) => tab.text())).toEqual([
        'My cargo',
        'My ships',
        'My bids',
        'My deals',
      ])
      for (const tab of tabs) {
        expect(tab.text()).not.toContain('\n')
        expect(tab.classes()).toContain('whitespace-nowrap')
        expect(tab.classes()).toContain('shrink-0')
      }
    } finally {
      window.innerWidth = originalWidth
      window.dispatchEvent(new Event('resize'))
    }
  })

  it('switching to bids fetches my bids and shows price, status badge and listing link', async () => {
    const bid: BidMineItem = {
      id: 'bid-1',
      bidderId: 'user-1',
      price: '150.00',
      note: null,
      status: 'WITHDRAWN',
      createdAt: '2026-11-29T00:00:00.000Z',
      auctionId: 'auc-1',
      listing: {
        id: 'cargo-1',
        kind: 'cargo',
        from: 'Lisbon',
        to: 'Rotterdam',
        date: '2026-12-10T00:00:00.000Z',
      },
      deal: null,
    }
    vi.mocked(bidsApi.mine).mockResolvedValue(response([bid]))
    const { wrapper } = await render()

    await wrapper.find('#my-listings-bids-tab').trigger('click')
    await flushPromises()

    expect(bidsApi.mine).toHaveBeenCalled()
    const panel = wrapper.find('#my-listings-bids-panel')
    expect(panel.text()).toContain('150.00')
    expect(panel.text()).toContain('WITHDRAWN')
    expect(panel.find('a[href="/cargos/cargo-1"]').exists()).toBe(true)
  })

  it('withdraws an ACTIVE bid from the bids tab', async () => {
    const bid: BidMineItem = {
      id: 'bid-1',
      bidderId: 'user-1',
      price: '150.00',
      note: null,
      status: 'ACTIVE',
      createdAt: '2026-11-29T00:00:00.000Z',
      auctionId: 'auc-1',
      listing: {
        id: 'cargo-1',
        kind: 'cargo',
        from: 'Lisbon',
        to: 'Rotterdam',
        date: '2026-12-10T00:00:00.000Z',
      },
      deal: null,
    }
    vi.mocked(bidsApi.mine).mockResolvedValue(response([bid]))
    vi.mocked(bidsApi.withdraw).mockResolvedValue(response({ ...bid, status: 'WITHDRAWN' }))
    const { wrapper } = await render()

    await wrapper.find('#my-listings-bids-tab').trigger('click')
    await flushPromises()

    const withdraw = wrapper.findAll('button').find((b) => b.text() === 'Withdraw')
    expect(withdraw).toBeDefined()
    await withdraw!.trigger('click')
    await flushPromises()

    expect(bidsApi.withdraw).toHaveBeenCalledWith('bid-1')
  })

  it('switching to deals fetches my deals and shows acceptBy countdown and owner-only Reject', async () => {
    const me: Me = {
      id: 'user-1',
      email: 'me@shortcut.test',
      username: 'me',
      role: 'CARGO_OWNER',
      verified: true,
      profile: null,
      cargoProfile: null,
      shipProfile: null,
      brokerProfile: null,
      rating: { average: null, count: 0 },
    }
    const deal: DealView = {
      id: 'deal-1',
      auctionId: 'auc-1',
      cargoId: 'cargo-1',
      shipId: null,
      buyerId: 'user-2',
      sellerId: 'user-1',
      price: '150.00',
      status: 'PROPOSED',
      rejectReason: null,
      acceptBy: '2999-12-10T00:00:00.000Z',
      completedAt: null,
      createdAt: '2026-11-29T00:00:00.000Z',
      updatedAt: '2026-11-29T00:00:00.000Z',
      listing: {
        id: 'cargo-1',
        kind: 'cargo',
        from: 'Lisbon',
        to: 'Rotterdam',
        date: '2026-12-10T00:00:00.000Z',
      },
      myRating: null,
      canRate: false,
    }
    vi.mocked(dealsApi.list).mockResolvedValue(response([deal]))
    const { wrapper } = await render()
    useAuthStore().setUser(me)

    await wrapper.find('#my-listings-deals-tab').trigger('click')
    await flushPromises()

    expect(dealsApi.list).toHaveBeenCalled()
    const panel = wrapper.find('#my-listings-deals-panel')
    expect(panel.text()).toContain('PROPOSED')
    expect(panel.text()).toContain('2999-12-10')
    expect(panel.find('a[href="/cargos/cargo-1"]').exists()).toBe(true)
    expect(panel.findAll('button').some((b) => b.text() === 'Reject')).toBe(true)
  })

  it('shows rate action for completed unrated deals and submits rating', async () => {
    const me: Me = {
      id: 'user-1',
      email: 'me@shortcut.test',
      username: 'me',
      role: 'CARGO_OWNER',
      verified: true,
      profile: null,
      cargoProfile: null,
      shipProfile: null,
      brokerProfile: null,
      rating: { average: null, count: 0 },
    }
    const deal: DealView = {
      id: 'deal-1',
      auctionId: 'auc-1',
      cargoId: 'cargo-1',
      shipId: null,
      buyerId: 'user-2',
      sellerId: 'user-1',
      price: '150.00',
      status: 'COMPLETED',
      rejectReason: null,
      acceptBy: '2026-12-10T00:00:00.000Z',
      completedAt: '2026-12-11T00:00:00.000Z',
      createdAt: '2026-11-29T00:00:00.000Z',
      updatedAt: '2026-12-11T00:00:00.000Z',
      listing: { id: 'cargo-1', kind: 'cargo', from: 'Lisbon', to: 'Rotterdam', date: '2026-12-10T00:00:00.000Z' },
      myRating: null,
      canRate: true,
    }
    const rated: DealView = {
      ...deal,
      canRate: false,
      myRating: { id: 'r1', score: 5, comment: 'ok', createdAt: '2026-12-12T00:00:00.000Z' },
    }
    vi.mocked(dealsApi.list).mockResolvedValue(response([deal]))
    vi.mocked(dealsApi.rate).mockResolvedValue(response(rated))
    const { wrapper } = await render()
    useAuthStore().setUser(me)

    await wrapper.find('#my-listings-deals-tab').trigger('click')
    await flushPromises()

    const rateBtn = wrapper.findAll('button').find((b) => b.text() === 'Rate counterparty')
    expect(rateBtn).toBeDefined()
    await rateBtn!.trigger('click')
    await flushPromises()

    const score = wrapper.find('select[aria-label="Score"]')
    expect(score.exists()).toBe(true)
    await score.setValue('5')

    const comment = wrapper.find('textarea[aria-label="Comment (optional)"]')
    expect(comment.exists()).toBe(true)
    await comment.setValue('ok')

    const submit = wrapper.findAll('button').find((b) => b.text() === 'Submit rating')
    expect(submit).toBeDefined()
    await submit!.trigger('click')
    await flushPromises()

    expect(dealsApi.rate).toHaveBeenCalledWith('deal-1', { score: 5, comment: 'ok' })
  })

  it('shows rated state for a completed deal already rated', async () => {
    const me: Me = {
      id: 'user-1',
      email: 'me@shortcut.test',
      username: 'me',
      role: 'CARGO_OWNER',
      verified: true,
      profile: null,
      cargoProfile: null,
      shipProfile: null,
      brokerProfile: null,
      rating: { average: null, count: 0 },
    }
    const deal: DealView = {
      id: 'deal-1',
      auctionId: 'auc-1',
      cargoId: 'cargo-1',
      shipId: null,
      buyerId: 'user-2',
      sellerId: 'user-1',
      price: '150.00',
      status: 'COMPLETED',
      rejectReason: null,
      acceptBy: '2026-12-10T00:00:00.000Z',
      completedAt: '2026-12-11T00:00:00.000Z',
      createdAt: '2026-11-29T00:00:00.000Z',
      updatedAt: '2026-12-11T00:00:00.000Z',
      listing: { id: 'cargo-1', kind: 'cargo', from: 'Lisbon', to: 'Rotterdam', date: '2026-12-10T00:00:00.000Z' },
      myRating: { id: 'r1', score: 4, comment: null, createdAt: '2026-12-12T00:00:00.000Z' },
      canRate: false,
    }
    vi.mocked(dealsApi.list).mockResolvedValue(response([deal]))
    const { wrapper } = await render()
    useAuthStore().setUser(me)

    await wrapper.find('#my-listings-deals-tab').trigger('click')
    await flushPromises()

    const panel = wrapper.find('#my-listings-deals-panel')
    expect(panel.text()).toContain('You rated 4/5')
    expect(panel.findAll('button').some((b) => b.text() === 'Rate counterparty')).toBe(false)
  })

  it('shows Message action for deal counterparty and opens conversation', async () => {
    const me: Me = {
      id: 'user-1',
      email: 'me@shortcut.test',
      username: 'me',
      role: 'CARGO_OWNER',
      verified: true,
      profile: null,
      cargoProfile: null,
      shipProfile: null,
      brokerProfile: null,
      rating: { average: null, count: 0 },
    }
    const deal: DealView = {
      id: 'deal-1',
      auctionId: 'auc-1',
      cargoId: 'cargo-1',
      shipId: null,
      buyerId: 'user-2',
      sellerId: 'user-1',
      price: '150.00',
      status: 'PROPOSED',
      rejectReason: null,
      acceptBy: '2999-12-10T00:00:00.000Z',
      completedAt: null,
      createdAt: '2026-11-29T00:00:00.000Z',
      updatedAt: '2026-11-29T00:00:00.000Z',
      listing: { id: 'cargo-1', kind: 'cargo', from: 'Lisbon', to: 'Rotterdam', date: '2026-12-10T00:00:00.000Z' },
      myRating: null,
      canRate: false,
    }
    vi.mocked(dealsApi.list).mockResolvedValue(response([deal]))
    vi.mocked(conversationsApi.create).mockResolvedValue(response({
      id: 'c1',
      dealId: 'deal-1',
      otherUser: { id: 'user-2', username: 'buyer', role: 'SHIP_OWNER' },
      lastMessage: null,
      unreadCount: 0,
      lastMessageAt: null,
      createdAt: '2026-12-01T09:00:00.000Z',
      updatedAt: '2026-12-01T09:00:00.000Z',
    }))

    const { wrapper, router } = await render()
    useAuthStore().setUser(me)

    await wrapper.find('#my-listings-deals-tab').trigger('click')
    await flushPromises()

    const msgBtn = wrapper.findAll('button').find((b) => b.text() === 'Message')
    expect(msgBtn).toBeDefined()
    await msgBtn!.trigger('click')
    await flushPromises()

    expect(conversationsApi.create).toHaveBeenCalledWith({ userId: 'user-2', dealId: 'deal-1' })
    expect(router.currentRoute.value.name).toBe('conversation')
    expect(router.currentRoute.value.params.id).toBe('c1')
  })
})
