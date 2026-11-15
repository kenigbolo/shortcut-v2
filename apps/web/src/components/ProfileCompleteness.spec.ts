import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ProfileCompleteness from '@/components/ProfileCompleteness.vue'

describe('profile completeness', () => {
  it('renders nothing when there is nothing to measure', () => {
    const wrapper = mount(ProfileCompleteness, { props: { items: [] } })

    expect(wrapper.text()).toBe('')
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
  })

  it('renders the meter and missing copy for partial profiles', () => {
    const wrapper = mount(ProfileCompleteness, {
      props: {
        items: [
          { label: 'Full name', done: true },
          { label: 'Phone', done: false },
        ],
      },
    })

    expect(wrapper.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('50')
    expect(wrapper.text()).toContain('Add phone to complete your profile.')
  })
})
