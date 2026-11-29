import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import StatusBadge from '@/components/StatusBadge.vue'

describe('status badge', () => {
  it.each(['OPEN', 'CLOSED', 'CANCELLED'] as const)('renders the %s status', (status) => {
    const wrapper = mount(StatusBadge, { props: { status } })
    expect(wrapper.text()).toBe(status)
    expect(wrapper.classes().join(' ')).toContain('rounded-full')
  })

  it('gives open, closed and cancelled listings distinct visual treatments', () => {
    const open = mount(StatusBadge, { props: { status: 'OPEN' } }).classes().join(' ')
    const closed = mount(StatusBadge, { props: { status: 'CLOSED' } }).classes().join(' ')
    const cancelled = mount(StatusBadge, { props: { status: 'CANCELLED' } }).classes().join(' ')

    expect(open).toContain('bg-success-soft')
    expect(closed).not.toBe(open)
    expect(closed).toContain('bg-sand')
    expect(cancelled).toContain('bg-surface-soft')
    expect(cancelled).not.toBe(closed)
  })
})
