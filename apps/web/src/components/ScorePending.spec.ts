import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ScorePending from '@/components/ScorePending.vue'

describe('score pending', () => {
  it('shows a muted placeholder with an explanatory tooltip', () => {
    const wrapper = mount(ScorePending)

    expect(wrapper.text()).toBe('Score pending')
    expect(wrapper.attributes('title')).toBe('Optimizer scores will appear here.')
    expect(wrapper.attributes('aria-label')).toBe('Score pending. Optimizer scores will appear here.')
    expect(wrapper.classes().join(' ')).toContain('text-muted')
  })
})
