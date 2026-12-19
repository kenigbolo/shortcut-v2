import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { portsApi } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import FilterBar from '@/components/FilterBar.vue'
import type { Me, Port } from '@/types/api'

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

async function render(
  mode: 'cargo' | 'ship',
  filters: Record<string, unknown> = {},
  extraProps: Record<string, unknown> = {},
) {
  const wrapper = mount(FilterBar, {
    props: { mode, filters, ports, ...extraProps },
    attachTo: document.body,
  })
  await flushPromises()
  return wrapper
}

describe('filter bar', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('searches open cargo listings by default', async () => {
    const wrapper = await render('cargo')

    await wrapper.find('form').trigger('submit')

    expect(wrapper.emitted('search')?.[0][0]).toMatchObject({ status: 'OPEN' })
    expect(wrapper.emitted('search')?.[0][0]).not.toHaveProperty('minSpace')
    expect(portsApi.list).not.toHaveBeenCalled()
  })

  it('emits updated cargo filters as fields change', async () => {
    const wrapper = await render('cargo')

    await wrapper.find('#cargo-filter-min-weight').setValue('12')
    await wrapper.find('#cargo-filter-type').setValue('BULK')
    await wrapper.find('#cargo-filter-from-date').setValue('2026-12-01')

    const emitted = wrapper.emitted('update:filters') ?? []
    expect(emitted[emitted.length - 1][0]).toMatchObject({
      minWeight: '12',
      type: 'BULK',
      fromDate: '2026-12-01',
      status: 'OPEN',
    })
    expect(emitted[emitted.length - 1][0]).not.toHaveProperty('minSpace')
  })

  it('never lets an anonymous visitor search non-open listings', async () => {
    const wrapper = await render('cargo', { status: 'CLOSED' })
    const status = wrapper.find('#cargo-filter-status')

    expect((status.element as HTMLSelectElement).value).toBe('OPEN')
    expect((status.element as HTMLSelectElement).disabled).toBe(true)
    expect(status.findAll('option').map((option) => option.text())).toEqual(['Open'])

    await wrapper.find('form').trigger('submit')
    expect(wrapper.emitted('search')?.[0][0]).toMatchObject({ status: 'OPEN' })
  })

  it('keeps a signed-in visitor in open-only browse mode', async () => {
    useAuthStore().user = { ...owner, role: 'BROKER' }
    const wrapper = await render('cargo')
    const status = wrapper.find('#cargo-filter-status')

    expect((status.element as HTMLSelectElement).value).toBe('OPEN')
    expect((status.element as HTMLSelectElement).disabled).toBe(true)
    expect(status.findAll('option').map((option) => option.text())).toEqual(['Open'])

    await wrapper.find('form').trigger('submit')
    expect(wrapper.emitted('search')?.[0][0]).toMatchObject({ status: 'OPEN' })
  })

  it('offers all statuses when owner=me is set', async () => {
    useAuthStore().user = { ...owner }
    const wrapper = await render('cargo', { owner: 'me' })
    const status = wrapper.find('#cargo-filter-status')

    expect((status.element as HTMLSelectElement).disabled).toBe(false)
    expect(status.findAll('option').map((option) => option.text())).toEqual([
      'Open',
      'Closed',
      'Cancelled',
    ])

    await status.setValue('CLOSED')
    const emitted = wrapper.emitted('update:filters') ?? []
    expect(emitted[emitted.length - 1][0]).toMatchObject({ owner: 'me', status: 'CLOSED' })
  })

  it('supports an explicit ownerMode prop for ship reuse', async () => {
    const wrapper = await render('ship', {}, { ownerMode: true })
    const status = wrapper.find('#ship-filter-status')

    expect((status.element as HTMLSelectElement).disabled).toBe(false)
    await status.setValue('CANCELLED')
    expect(wrapper.emitted('search')).toBeUndefined()

    const emitted = wrapper.emitted('update:filters') ?? []
    expect(emitted[emitted.length - 1][0]).toMatchObject({ owner: 'me', status: 'CANCELLED' })
  })

  it('sanitises a stale non-open status when the mode changes', async () => {
    useAuthStore().user = { ...owner }
    const wrapper = await render('cargo', { owner: 'me', status: 'CLOSED' })

    expect((wrapper.find('#cargo-filter-status').element as HTMLSelectElement).value).toBe('CLOSED')

    await wrapper.setProps({ filters: { status: 'CLOSED' } })
    await flushPromises()

    const status = wrapper.find('#cargo-filter-status')
    expect((status.element as HTMLSelectElement).value).toBe('OPEN')
    expect((status.element as HTMLSelectElement).disabled).toBe(true)

    await wrapper.find('form').trigger('submit')
    expect(wrapper.emitted('search')?.[0][0]).toMatchObject({ status: 'OPEN' })
  })

  it('uses space filters and ship types in ship mode', async () => {
    const wrapper = await render('ship')
    expect(wrapper.text()).toContain('Min space (t)')

    await wrapper.find('#ship-filter-min-space').setValue('500')
    await wrapper.find('form').trigger('submit')

    expect(wrapper.emitted('search')?.[0][0]).toMatchObject({ minSpace: '500', status: 'OPEN' })
    expect(wrapper.emitted('search')?.[0][0]).not.toHaveProperty('minWeight')
  })
})
