import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import MatchRecommendations from '@/components/MatchRecommendations.vue'
import type { CargoMatch, ShipMatch } from '@/types/api'

const cargoMatch: CargoMatch = {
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
  score: {
    utilizationPct: 82.5,
    ballastNm: 120.3,
    co2KgPerTonneMile: 12.1,
    suggestedSpeedKnots: 13.5,
    confidence: 0.91,
    explanation: 'Good fit: close ballast and strong utilization.',
    computedAt: '2026-12-20T10:00:00.000Z',
  },
}

const pendingShipMatch: CargoMatch = {
  ship: {
    ...cargoMatch.ship,
    id: 'ship-2',
    presentPort: { id: 'port-3', name: 'Hamburg', country: 'DE' },
    destinationPort: null,
  },
  score: null,
}

const shipMatch: ShipMatch = {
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
}

async function mountComponent(props: {
  kind: 'cargo' | 'ship'
  items: CargoMatch[] | ShipMatch[]
  loading: boolean
  error: string | null
}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/cargos/:id', name: 'cargo-detail', component: { template: '<div />' } },
      { path: '/ships/:id', name: 'ship-detail', component: { template: '<div />' } },
    ],
  })
  await router.push('/')
  await router.isReady()
  return mount(MatchRecommendations, {
    props,
    global: { plugins: [router] },
  })
}

describe('MatchRecommendations', () => {
  it('renders scored cargo matches with key metrics and explanation', async () => {
    const wrapper = await mountComponent({
      kind: 'cargo',
      items: [cargoMatch],
      loading: false,
      error: null,
    })

    expect(wrapper.text()).toContain('Recommended ships')
    expect(wrapper.text()).toContain('Lisbon')
    expect(wrapper.text()).toContain('Rotterdam')
    expect(wrapper.text()).toContain('82.5%')
    expect(wrapper.text()).toContain('120.3 nm')
    expect(wrapper.text()).toContain('12.1')
    expect(wrapper.text()).toContain('13.5 kn')
    expect(wrapper.text()).toContain('Good fit: close ballast and strong utilization.')
    expect(wrapper.find('a[href="/ships/ship-1"]').exists()).toBe(true)
  })

  it('renders "Score pending" when a match has no score', async () => {
    const wrapper = await mountComponent({
      kind: 'cargo',
      items: [pendingShipMatch],
      loading: false,
      error: null,
    })

    expect(wrapper.text()).toContain('Score pending')
    expect(wrapper.text()).toContain('Hamburg')
  })

  it('renders an empty state when there are no matches', async () => {
    const wrapper = await mountComponent({
      kind: 'ship',
      items: [],
      loading: false,
      error: null,
    })

    expect(wrapper.text()).toContain('No matches yet')
  })

  it('emits refresh when the refresh button is clicked', async () => {
    const wrapper = await mountComponent({
      kind: 'ship',
      items: [shipMatch],
      loading: false,
      error: null,
    })

    const button = wrapper.findAll('button').find((b) => b.text().includes('Refresh'))
    expect(button).toBeDefined()
    await button!.trigger('click')

    expect(wrapper.emitted('refresh')).toHaveLength(1)
  })

  it('shows an error message when loading fails', async () => {
    const wrapper = await mountComponent({
      kind: 'cargo',
      items: [],
      loading: false,
      error: 'Could not load matches.',
    })

    expect(wrapper.text()).toContain('Could not load matches.')
  })
})
