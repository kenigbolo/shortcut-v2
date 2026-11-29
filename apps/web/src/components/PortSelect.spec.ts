import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { AxiosResponse } from 'axios'
import { portsApi } from '@/api/client'
import PortSelect from '@/components/PortSelect.vue'
import type { Port } from '@/types/api'

vi.mock('@/api/client', () => ({
  portsApi: { list: vi.fn() },
}))

const ports: Port[] = [
  { id: 'port-1', name: 'Lisbon', country: 'PT', lat: 38.7, lon: -9.1 },
  { id: 'port-2', name: 'Rotterdam', country: 'NL', lat: 51.9, lon: 4.5 },
  { id: 'port-3', name: 'Porto', country: 'PT', lat: 41.1, lon: -8.6 },
]

const mounted: Array<ReturnType<typeof mount>> = []

function render(props: Record<string, unknown> = {}) {
  const wrapper = mount(PortSelect, {
    props: { id: 'origin', label: 'Origin port', modelValue: 'port-1', ports, ...props },
    attachTo: document.body,
  })
  mounted.push(wrapper)
  return wrapper
}

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
})

describe('port select', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('announces the field label and selected port on an accessible trigger', () => {
    const wrapper = render()
    const trigger = wrapper.find('#origin')

    expect(trigger.attributes('aria-label')).toBe('Origin port, Lisbon, PT')
    expect(trigger.attributes('aria-haspopup')).toBe('listbox')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('label[for="origin"]').text()).toBe('Origin port')
  })

  it('filters ports by name or country and emits the port id when one is chosen', async () => {
    const wrapper = render()
    await wrapper.find('#origin').trigger('click')
    await flushPromises()

    const search = wrapper.find('[role="combobox"]')
    expect(search.attributes('aria-controls')).toBe('origin-listbox')
    expect(wrapper.findAll('[role="option"]')).toHaveLength(3)

    await search.setValue('NL')
    const options = wrapper.findAll('[role="option"]')
    expect(options).toHaveLength(1)
    expect(options[0].text()).toContain('Rotterdam')

    await options[0].trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([['port-2']])
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
  })

  it('supports keyboard selection and returns focus to the trigger', async () => {
    const wrapper = render({ modelValue: '' })
    await wrapper.find('#origin').trigger('keydown', { key: 'ArrowDown' })
    await flushPromises()

    const search = wrapper.find('[role="combobox"]')
    await search.trigger('keydown', { key: 'ArrowDown' })
    await search.trigger('keydown', { key: 'Enter' })
    await flushPromises()

    expect(wrapper.emitted('update:modelValue')).toEqual([['port-2']])
    expect(document.activeElement).toBe(wrapper.find('#origin').element)
  })

  it('loads ports from the store when no ports prop is supplied', async () => {
    vi.mocked(portsApi.list).mockResolvedValue({ data: ports } as AxiosResponse<Port[]>)
    const wrapper = render({ ports: undefined })

    await flushPromises()
    await wrapper.find('#origin').trigger('click')
    await flushPromises()

    expect(portsApi.list).toHaveBeenCalledWith({ page: 1, limit: 100 })
    expect(wrapper.find('[role="listbox"]').text()).toContain('Rotterdam')
    expect(wrapper.find('[role="listbox"]').text()).toContain('Porto')
  })
})
