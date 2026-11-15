import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import CountrySelect from '@/components/CountrySelect.vue'

const options = ['Norway', 'Portugal', 'Spain']

const Harness = defineComponent({
  components: { CountrySelect },
  setup() {
    const country = ref('Portugal')
    return { country, options }
  },
  template: `<CountrySelect id="country" v-model="country" :options="options" label="Country" />`,
})

const mounted: Array<ReturnType<typeof mount>> = []

function render(): ReturnType<typeof mount> {
  const wrapper = mount(Harness, { attachTo: document.body })
  mounted.push(wrapper)
  return wrapper
}

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
})

async function open(wrapper: ReturnType<typeof mount>, key = 'Enter') {
  await wrapper.find('#country').trigger('keydown', { key })
  await flushPromises()
  return wrapper.find('[role="combobox"]')
}

describe('country select', () => {
  it('announces the field label and current value on the trigger', () => {
    const wrapper = render()
    const trigger = wrapper.find('#country')

    expect(trigger.attributes('aria-label')).toBe('Country, Portugal')
    expect(trigger.attributes('aria-haspopup')).toBe('listbox')
    expect(trigger.attributes('aria-expanded')).toBe('false')
  })

  it.each(['Enter', ' ', 'ArrowDown'])('opens with %s and wires the combobox', async (key) => {
    const wrapper = render()
    const input = await open(wrapper, key)

    expect(wrapper.find('[role="listbox"]').exists()).toBe(true)
    expect(input.attributes('role')).toBe('combobox')
    expect(input.attributes('aria-expanded')).toBe('true')
    expect(input.attributes('aria-controls')).toBe('country-listbox')
    expect(input.attributes('aria-activedescendant')).toBe('country-listbox-option-1')
  })

  it('filters options as the user types and keeps focus in the input', async () => {
    const wrapper = render()
    const input = await open(wrapper)

    await input.setValue('nor')

    const listbox = wrapper.find('[role="listbox"]')
    expect(listbox.text()).toContain('Norway')
    expect(listbox.text()).not.toContain('Portugal')
    expect(input.attributes('aria-activedescendant')).toBe('country-listbox-option-0')
    expect(document.activeElement).toBe(input.element)
  })

  it('moves the active option with the arrow keys', async () => {
    const wrapper = render()
    const input = await open(wrapper)

    expect(input.attributes('aria-activedescendant')).toBe('country-listbox-option-1')

    await input.trigger('keydown', { key: 'ArrowDown' })
    expect(input.attributes('aria-activedescendant')).toBe('country-listbox-option-2')

    await input.trigger('keydown', { key: 'ArrowUp' })
    expect(input.attributes('aria-activedescendant')).toBe('country-listbox-option-1')

    await input.trigger('keydown', { key: 'ArrowUp' })
    expect(input.attributes('aria-activedescendant')).toBe('country-listbox-option-0')
  })

  it('selects the active option with Enter and returns focus to the trigger', async () => {
    const wrapper = render()
    const input = await open(wrapper)

    await input.setValue('spa')
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()

    expect(wrapper.find('#country').text()).toContain('Spain')
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.find('#country').element)
  })

  it('closes on Escape and restores focus to the trigger', async () => {
    const wrapper = render()
    const input = await open(wrapper)

    await input.trigger('keydown', { key: 'Escape' })
    await flushPromises()

    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.find('#country').element)
  })

  it('closes when focus leaves the component on Tab', async () => {
    const wrapper = render()
    const input = await open(wrapper)

    input.element.dispatchEvent(
      new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }),
    )
    await flushPromises()

    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
  })
})
