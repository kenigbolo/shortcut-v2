import { createApp } from 'vue'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/inter/latin-800.css'
import './style.css'
import App from './App.vue'
import { setUnauthorizedHandler } from './api/client'
import router from './router'
import { pinia } from './stores'
import { useAuthStore } from './stores/auth'

const app = createApp(App)

app.use(pinia)
app.use(router)

setUnauthorizedHandler(() => {
  const auth = useAuthStore(pinia)
  auth.clearSession()

  const current = router.currentRoute.value
  if (current.name === 'login' || current.name === 'register') return

  if (current.meta.requiresAuth) {
    void router.replace({
      name: 'login',
      query: { redirect: current.fullPath },
    })
  }
})

void router.isReady().then(() => {
  app.mount('#app')
})
