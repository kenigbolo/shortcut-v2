import type { Pinia } from 'pinia'
import type { Router } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'

/**
 * Drop every piece of user-scoped state. Called on logout and whenever the
 * API tells us the session is gone, so that no data of the previous account
 * can leak into the next one.
 */
export function clearUserScopedStores(pinia: Pinia): void {
  useAuthStore(pinia).clearSession()
  useProfileStore(pinia).clear()
}

/**
 * Handler registered with the API client: the session is definitively gone,
 * so clear the user-scoped stores and send the visitor back to the login
 * screen (remembering where they wanted to go).
 */
export function createUnauthorizedHandler(pinia: Pinia, router: Router): () => void {
  return () => {
    clearUserScopedStores(pinia)

    const current = router.currentRoute.value
    if (current.name === 'login' || current.name === 'register') return

    if (current.meta.requiresAuth) {
      void router.replace({
        name: 'login',
        query: { redirect: current.fullPath },
      })
    }
  }
}
