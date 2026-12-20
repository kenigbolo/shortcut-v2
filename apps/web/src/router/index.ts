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
    path: '/cargos',
    name: 'cargo-list',
    component: () => import('@/views/CargoListView.vue'),
  },
  {
    path: '/cargos/new',
    name: 'cargo-create',
    component: () => import('@/views/CargoCreateView.vue'),
    meta: { requiresAuth: true, roles: ['CARGO_OWNER'] },
  },
  {
    path: '/cargos/:id/edit',
    name: 'cargo-edit',
    component: () => import('@/views/CargoEditView.vue'),
    meta: { requiresAuth: true, roles: ['CARGO_OWNER'] },
  },
  {
    path: '/cargos/:id',
    name: 'cargo-detail',
    component: () => import('@/views/CargoDetailView.vue'),
  },
  {
    path: '/ships',
    name: 'ship-list',
    component: () => import('@/views/ShipListView.vue'),
  },
  {
    path: '/ships/new',
    name: 'ship-create',
    component: () => import('@/views/ShipCreateView.vue'),
    meta: { requiresAuth: true, roles: ['SHIP_OWNER'] },
  },
  {
    path: '/ships/:id/edit',
    name: 'ship-edit',
    component: () => import('@/views/ShipEditView.vue'),
    meta: { requiresAuth: true, roles: ['SHIP_OWNER'] },
  },
  {
    path: '/ships/:id',
    name: 'ship-detail',
    component: () => import('@/views/ShipDetailView.vue'),
  },
  {
    path: '/my-listings',
    name: 'my-listings',
    component: () => import('@/views/MyListingsView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/inbox',
    name: 'inbox',
    component: () => import('@/views/InboxView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/inbox/:id',
    name: 'conversation',
    component: () => import('@/views/ConversationView.vue'),
    meta: { requiresAuth: true },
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
    const needsSession = Boolean(to.meta.requiresAuth || to.meta.guestOnly || to.meta.roles)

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

    const roles = to.meta.roles
    if (Array.isArray(roles) && auth.user && !roles.includes(auth.user.role)) {
      if (auth.user.role === 'SHIP_OWNER') return { name: 'ship-list' }
      if (auth.user.role === 'CARGO_OWNER') return { name: 'cargo-list' }
      return { name: 'profile' }
    }

    return true
  })

  return router
}

export default createAppRouter(pinia)
