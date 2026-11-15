import type { Pinia } from 'pinia'
import { createRouter, createWebHistory, type Router, type RouterHistory } from 'vue-router'
import { pinia } from '@/stores'
import { useAuthStore } from '@/stores/auth'

export const routes = [
  {
    path: '/',
    name: 'home',
    component: () => import('@/views/LandingView.vue'),
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { guestOnly: true },
  },
  {
    path: '/register',
    name: 'register',
    component: () => import('@/views/RegisterView.vue'),
    meta: { guestOnly: true },
  },
  {
    path: '/profile',
    name: 'profile',
    component: () => import('@/views/ProfileView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/u/:id',
    name: 'public-profile',
    component: () => import('@/views/PublicProfileView.vue'),
  },
  {
    path: '/ports',
    name: 'ports',
    component: () => import('@/views/PortsView.vue'),
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/views/NotFoundView.vue'),
  },
]

export function createAppRouter(
  store: Pinia,
  history: RouterHistory = createWebHistory(import.meta.env.BASE_URL),
): Router {
  const router = createRouter({
    history,
    scrollBehavior(to, _from, savedPosition) {
      if (savedPosition) return savedPosition
      if (to.hash) return { el: to.hash, behavior: 'smooth' }
      return { top: 0 }
    },
    routes,
  })

  router.beforeEach(async (to) => {
    const auth = useAuthStore(store)
    const needsSession = Boolean(to.meta.requiresAuth || to.meta.guestOnly)

    // On a hard refresh the in-memory user is gone but the httpOnly cookies may
    // still be valid. Probe once on app start — on every route, so public
    // pages still show the signed-in account.
    if (!auth.user && !auth.sessionChecked) {
      const probe = auth.fetchMe()
      if (needsSession) {
        // The route decision depends on the session, so wait for the answer.
        await probe
      } else {
        // On public routes the probe keeps running in the background: the
        // header stays neutral until it resolves.
        void probe
      }
    }

    if (to.meta.requiresAuth && !auth.isAuthenticated) {
      return { name: 'login', query: { redirect: to.fullPath } }
    }

    if (to.meta.guestOnly && auth.isAuthenticated) {
      return { name: 'profile' }
    }

    return true
  })

  return router
}

export default createAppRouter(pinia)
