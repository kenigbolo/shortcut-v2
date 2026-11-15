import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter, RouterView, type Router } from 'vue-router'
import {
  UNSAVED_CHANGES_MESSAGE,
  useUnsavedChangesGuard,
} from '@/composables/useUnsavedChanges'

const DirtyForm = defineComponent({
  setup() {
    const dirty = ref(false)
    useUnsavedChangesGuard(() => dirty.value)
    return { dirty }
  },
  template: `
    <button id="make-dirty" type="button" @click="dirty = true">Edit</button>
    <button id="make-clean" type="button" @click="dirty = false">Save</button>
  `,
})

const Blank = defineComponent({ template: '<p>Elsewhere</p>' })

let mounted: ReturnType<typeof mount> | null = null

async function renderHarness(): Promise<{ router: Router; wrapper: ReturnType<typeof mount> }> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/profile', name: 'profile', component: DirtyForm },
      { path: '/ports', name: 'ports', component: Blank },
    ],
  })
  await router.push('/profile')
  await router.isReady()

  const wrapper = mount(
    { components: { RouterView }, template: '<RouterView />' },
    { global: { plugins: [router] } },
  )
  mounted = wrapper
  await flushPromises()
  return { router, wrapper }
}

describe('unsaved changes guard', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    mounted?.unmount()
    mounted = null
    vi.restoreAllMocks()
  })

  it('blocks in-app navigation while the form is dirty', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { router, wrapper } = await renderHarness()

    await wrapper.find('#make-dirty').trigger('click')
    await router.push('/ports')

    expect(confirm).toHaveBeenCalledWith(UNSAVED_CHANGES_MESSAGE)
    expect(router.currentRoute.value.path).toBe('/profile')
  })

  it('lets the user leave after confirming', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { router, wrapper } = await renderHarness()

    await wrapper.find('#make-dirty').trigger('click')
    await router.push('/ports')

    expect(confirm).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/ports')
  })

  it('never asks once the form is clean again', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { router, wrapper } = await renderHarness()

    await wrapper.find('#make-dirty').trigger('click')
    await wrapper.find('#make-clean').trigger('click')
    await router.push('/ports')

    expect(confirm).not.toHaveBeenCalled()
    expect(router.currentRoute.value.path).toBe('/ports')
  })

  it('asks the browser before a reload while the form is dirty', async () => {
    const { wrapper } = await renderHarness()

    const clean = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(clean)
    expect(clean.defaultPrevented).toBe(false)

    await wrapper.find('#make-dirty').trigger('click')

    const dirty = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(dirty)
    expect(dirty.defaultPrevented).toBe(true)
  })
})
