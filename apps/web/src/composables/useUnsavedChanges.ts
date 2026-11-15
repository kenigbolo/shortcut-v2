import { onBeforeUnmount, onMounted } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

export const UNSAVED_CHANGES_MESSAGE =
  'You have unsaved profile changes. Leave without saving?'

/**
 * Guard a form with unsaved edits. In-app navigation asks for confirmation via
 * `window.confirm`; a browser reload or tab close uses the native prompt.
 *
 * `isDirty` is read lazily so the guard always sees the latest form state and
 * stops asking as soon as the form is saved or reset.
 */
export function useUnsavedChangesGuard(isDirty: () => boolean): void {
  function onBeforeUnload(event: BeforeUnloadEvent): void {
    if (!isDirty()) return
    // Browsers ignore custom copy here, but preventDefault is what triggers
    // the native "leave site?" dialog.
    event.preventDefault()
    event.returnValue = ''
  }

  onMounted(() => {
    window.addEventListener('beforeunload', onBeforeUnload)
  })

  onBeforeUnmount(() => {
    window.removeEventListener('beforeunload', onBeforeUnload)
  })

  onBeforeRouteLeave(() => {
    if (!isDirty()) return true
    return window.confirm(UNSAVED_CHANGES_MESSAGE)
  })
}
