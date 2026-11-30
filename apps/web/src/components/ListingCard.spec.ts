import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import ListingCard from '@/components/ListingCard.vue'
import type { Cargo, Ship } from '@/types/api'

const cargo: Cargo = {
  id: 'cargo-1',
  ownerId: 'user-1',
  weight: '120.500',
  volume: '40',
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
  ownerId: 'user-2',
  grossTonne: '5000',
  deadWeight: '8000',
  imo: null,
  type: 'BULK_CARRIER',
  presentPort: { id: 'port-1', name: 'Lisbon', country: 'PT' },
  destinationPort: null,
  departureDate: '2026-12-05T00:00:00.000Z',
  availableSpace: '4200',
  price: null,
  status: 'CLOSED',
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-20T10:00:00.000Z',
  auction: null,
}

async function render(type: 'cargo' | 'ship', listing: Cargo | Ship) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/cargos/:id', name: 'cargo-detail', component: { template: '<div />' } },
      { path: '/ships/:id', name: 'ship-detail', component: { template: '<div />' } },
    ],
  })
  await router.push('/')
  await router.isReady()
  const wrapper = mount(ListingCard, { props: { type, listing }, global: { plugins: [router] } })
  return { wrapper, router }
}

describe('listing card', () => {
  it('summarises a cargo listing and links the whole card to its detail route', async () => {
    const { wrapper } = await render('cargo', cargo)
    const link = wrapper.find('a[href="/cargos/cargo-1"]')

    expect(link.exists()).toBe(true)
    expect(link.text()).toContain('Cargo')
    expect(link.text()).toContain('Bulk')
    expect(link.text()).toContain('Lisbon, PT')
    expect(link.text()).toContain('Rotterdam, NL')
    expect(link.text()).toContain('120.500 t')
    expect(link.text()).toContain('Arrival')
    expect(link.text()).toContain('2026')
    expect(link.text()).toContain('OPEN')
    expect(link.text()).toContain('Score pending')
  })

  it('summarises available space and departure for a ship listing', async () => {
    const { wrapper } = await render('ship', ship)
    const link = wrapper.find('a[href="/ships/ship-1"]')

    expect(link.exists()).toBe(true)
    expect(link.text()).toContain('Ship')
    expect(link.text()).toContain('Bulk carrier')
    expect(link.text()).toContain('Available space')
    expect(link.text()).toContain('4200 t')
    expect(link.text()).toContain('Departure')
    expect(link.text()).toContain('Destination open')
    expect(link.text()).toContain('CLOSED')
  })
})
