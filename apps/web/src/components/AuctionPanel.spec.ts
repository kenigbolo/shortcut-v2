import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import AuctionPanel from '@/components/AuctionPanel.vue'
import type { AuctionSummary, BidView } from '@/types/api'

const { auctionStore, bidStore, authStore } = vi.hoisted(() => ({
  auctionStore: {
    current: null as AuctionSummary | null,
    loading: false,
    error: null as string | null,
    fetch: vi.fn(),
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
    clearCurrent: vi.fn(),
  },
  bidStore: {
    mine: [] as BidView[],
    current: null as BidView | null,
    loading: false,
    error: null as string | null,
    fetchMine: vi.fn(),
    place: vi.fn(),
    update: vi.fn(),
    withdraw: vi.fn(),
    clearCurrent: vi.fn(),
  },
  authStore: { user: null as { id: string; role: string } | null },
}))

vi.mock('@/stores/auction', () => ({ useAuctionStore: () => auctionStore }))
vi.mock('@/stores/bid', () => ({ useBidStore: () => bidStore }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => authStore }))

const COMPETITOR_AMOUNT = '12400.00'

function bid(overrides: Partial<BidView> = {}): BidView {
  return {
    id: 'bid-1',
    bidderId: 'u9',
    price: COMPETITOR_AMOUNT,
    note: null,
    status: 'ACTIVE',
    createdAt: '2026-11-29T00:00:00.000Z',
    ...overrides,
  }
}

function summary(overrides: Partial<AuctionSummary> = {}): AuctionSummary {
  return {
    id: 'a1',
    status: 'OPEN',
    endsAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    bidCount: 2,
    winner: null,
    ...overrides,
  }
}

function mountPanel(props: Record<string, unknown> = {}): VueWrapper {
  return mount(AuctionPanel, {
    props: {
      listingId: 'cargo-1',
      kind: 'cargo',
      ownerId: 'u1',
      ...props,
    },
  })
}

describe('AuctionPanel', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    auctionStore.current = null
    auctionStore.loading = false
    auctionStore.error = null
    bidStore.mine = []
    bidStore.error = null
    authStore.user = null
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('shows countdown, bid count, bid form for the opposite role, and no competitor amounts', async () => {
    authStore.user = { id: 'u2', role: 'SHIP_OWNER' }
    auctionStore.current = summary({
      bidCount: 2,
      bids: [bid({ price: COMPETITOR_AMOUNT }), bid({ id: 'bid-2', price: '9999.00' })],
    })

    const wrapper = mountPanel({ kind: 'cargo', ownerId: 'u1' })
    await wrapper.vm.$nextTick()

    expect(wrapper.get('[data-testid="auction-countdown"]').text()).toMatch(/09:5\d|10:00/)
    expect(wrapper.get('[data-testid="bid-count"]').text()).toContain('2')
    expect(wrapper.find('input[type="number"][aria-label="Your bid (USD)"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain(COMPETITOR_AMOUNT)
    expect(wrapper.text()).not.toContain('9999.00')
  })

  it('hides the bid form from the same-side role', async () => {
    authStore.user = { id: 'u2', role: 'CARGO_OWNER' }
    auctionStore.current = summary({ bidCount: 2 })

    const wrapper = mountPanel({ kind: 'cargo', ownerId: 'u1' })
    await wrapper.vm.$nextTick()

    expect(wrapper.find('input[type="number"][aria-label="Your bid (USD)"]').exists()).toBe(false)
  })

  it('hides the bid form from the listing owner even on the opposite side', async () => {
    authStore.user = { id: 'u1', role: 'SHIP_OWNER' }
    auctionStore.current = summary({ bidCount: 2 })

    const wrapper = mountPanel({ kind: 'cargo', ownerId: 'u1' })
    await wrapper.vm.$nextTick()

    expect(wrapper.find('input[type="number"][aria-label="Your bid (USD)"]').exists()).toBe(false)
  })

  it('hides the bid form from brokers and logged-out visitors', async () => {
    auctionStore.current = summary()

    authStore.user = { id: 'u2', role: 'BROKER' }
    let wrapper = mountPanel({ kind: 'cargo', ownerId: 'u1' })
    await wrapper.vm.$nextTick()
    expect(wrapper.find('input[type="number"][aria-label="Your bid (USD)"]').exists()).toBe(false)
    wrapper.unmount()

    authStore.user = null
    wrapper = mountPanel({ kind: 'cargo', ownerId: 'u1' })
    await wrapper.vm.$nextTick()
    expect(wrapper.find('input[type="number"][aria-label="Your bid (USD)"]').exists()).toBe(false)
  })

  it('hides the bid form when the auction is not open', async () => {
    authStore.user = { id: 'u2', role: 'SHIP_OWNER' }
    auctionStore.current = summary({ status: 'CLOSED' })

    const wrapper = mountPanel({ kind: 'cargo', ownerId: 'u1' })
    await wrapper.vm.$nextTick()

    expect(wrapper.find('input[type="number"][aria-label="Your bid (USD)"]').exists()).toBe(false)
  })

  it('shows winner price only after close', async () => {
    authStore.user = { id: 'u2', role: 'SHIP_OWNER' }

    auctionStore.current = summary({ status: 'OPEN' })
    let wrapper = mountPanel()
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).not.toContain(COMPETITOR_AMOUNT)
    wrapper.unmount()

    auctionStore.current = summary({
      status: 'CLOSED',
      winner: { bidderId: 'u9', username: 'rival', price: COMPETITOR_AMOUNT },
    })
    wrapper = mountPanel()
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain(COMPETITOR_AMOUNT)
  })

  it('shows all amounts only to the listing owner', async () => {
    auctionStore.current = summary({
      bids: [bid({ price: COMPETITOR_AMOUNT }), bid({ id: 'bid-2', bidderId: 'u3', price: '9999.00' })],
    })

    authStore.user = { id: 'u1', role: 'CARGO_OWNER' }
    let wrapper = mountPanel({ kind: 'cargo', ownerId: 'u1' })
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain(COMPETITOR_AMOUNT)
    expect(wrapper.text()).toContain('9999.00')
    wrapper.unmount()

    authStore.user = { id: 'u2', role: 'SHIP_OWNER' }
    wrapper = mountPanel({ kind: 'cargo', ownerId: 'u1' })
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).not.toContain(COMPETITOR_AMOUNT)
    expect(wrapper.text()).not.toContain('9999.00')
  })

  it('places a bid with the entered amount and note', async () => {
    authStore.user = { id: 'u2', role: 'SHIP_OWNER' }
    auctionStore.current = summary()
    bidStore.place.mockResolvedValue(bid({ bidderId: 'u2', price: '100.00' }))

    const wrapper = mountPanel({ kind: 'cargo', ownerId: 'u1' })
    await wrapper.vm.$nextTick()

    await wrapper.get('input[type="number"][aria-label="Your bid (USD)"]').setValue('100.00')
    const note = wrapper.find('input[aria-label="Bid note (optional)"]')
    if (note.exists()) await note.setValue('hello')
    await wrapper.get('form').trigger('submit')
    await wrapper.vm.$nextTick()

    expect(bidStore.place).toHaveBeenCalledWith('a1', { price: '100.00', note: 'hello' })
  })

  it('shows the caller own bid with edit and withdraw controls', async () => {
    authStore.user = { id: 'u2', role: 'SHIP_OWNER' }
    auctionStore.current = summary({ ownBid: bid({ id: 'mine-1', bidderId: 'u2', price: '100.00' }) })

    const wrapper = mountPanel({ kind: 'cargo', ownerId: 'u1' })
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('100.00')
    const withdraw = wrapper
      .findAll('button')
      .find((button) => /withdraw/i.test(button.text()))
    expect(withdraw).toBeTruthy()

    await withdraw!.trigger('click')
    await wrapper.vm.$nextTick()
    expect(bidStore.withdraw).toHaveBeenCalledWith('mine-1')
  })

  it('edits the caller own bid', async () => {
    authStore.user = { id: 'u2', role: 'SHIP_OWNER' }
    auctionStore.current = summary({ ownBid: bid({ id: 'mine-1', bidderId: 'u2', price: '100.00' }) })
    bidStore.update.mockResolvedValue(bid({ id: 'mine-1', price: '110.00' }))

    const wrapper = mountPanel({ kind: 'cargo', ownerId: 'u1' })
    await wrapper.vm.$nextTick()

    const edit = wrapper.findAll('button').find((button) => /edit/i.test(button.text()))
    expect(edit).toBeTruthy()
    await edit!.trigger('click')
    await wrapper.vm.$nextTick()

    await wrapper.get('input[aria-label="Edit your bid (USD)"]').setValue('110.00')
    await wrapper.get('form[aria-label="Edit your bid"]').trigger('submit')
    await wrapper.vm.$nextTick()

    expect(bidStore.update).toHaveBeenCalledWith('mine-1', expect.objectContaining({ price: '110.00' }))
  })

  it('fetches on mount, subscribes to SSE on mount, unsubscribes on unmount', async () => {
    authStore.user = { id: 'u2', role: 'SHIP_OWNER' }
    auctionStore.current = summary()

    const wrapper = mountPanel({ kind: 'cargo', ownerId: 'u1', listingId: 'cargo-1', auctionId: 'a1' })
    await wrapper.vm.$nextTick()

    expect(auctionStore.fetch).toHaveBeenCalled()
    expect(auctionStore.subscribe).toHaveBeenCalledWith('a1')
    expect(bidStore.fetchMine).toHaveBeenCalled()

    wrapper.unmount()
    expect(auctionStore.unsubscribe).toHaveBeenCalled()
  })

  it('refetches on visibilitychange when the page becomes visible', async () => {
    authStore.user = { id: 'u2', role: 'SHIP_OWNER' }
    auctionStore.current = summary()

    const wrapper = mountPanel({ kind: 'cargo', ownerId: 'u1', listingId: 'cargo-1', auctionId: 'a1' })
    await wrapper.vm.$nextTick()
    auctionStore.fetch.mockClear()

    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(auctionStore.fetch).not.toHaveBeenCalled()

    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(auctionStore.fetch).toHaveBeenCalledWith('a1')

    wrapper.unmount()
  })

  it('countdown ticks every second derived from endsAt and stops on unmount', async () => {
    vi.useFakeTimers()
    authStore.user = { id: 'u2', role: 'SHIP_OWNER' }
    auctionStore.current = summary({
      endsAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    })

    const wrapper = mountPanel()
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="auction-countdown"]').text()).toMatch(/10:00/)

    vi.advanceTimersByTime(1000)
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="auction-countdown"]').text()).toMatch(/09:59/)

    const timersBefore = vi.getTimerCount()
    expect(timersBefore).toBeGreaterThan(0)
    wrapper.unmount()
    expect(vi.getTimerCount()).toBeLessThan(timersBefore)
  })

  it('countdown clock is aria-live off and activity list is aria-live polite', async () => {
    authStore.user = { id: 'u2', role: 'SHIP_OWNER' }
    auctionStore.current = summary({ bidCount: 2 })

    const wrapper = mountPanel()
    await wrapper.vm.$nextTick()

    expect(wrapper.get('[data-testid="auction-countdown"]').attributes('aria-live')).toBe('off')
    expect(wrapper.get('[data-testid="auction-activity"]').attributes('aria-live')).toBe('polite')
  })
})
