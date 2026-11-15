<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AuthLayout from '@/components/AuthLayout.vue'
import BaseButton from '@/components/BaseButton.vue'
import BaseInput from '@/components/BaseInput.vue'
import FormField from '@/components/FormField.vue'
import Toast from '@/components/Toast.vue'
import { useAuthStore } from '@/stores/auth'
import { describedBy } from '@/utils/format'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const form = reactive({ email: '', password: '' })
const touched = reactive({ email: false, password: false })
const submitted = ref(false)

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

onMounted(() => {
  auth.error = null
})

const emailError = computed(() => {
  if (!touched.email && !submitted.value) return ''
  if (!form.email.trim()) return 'Enter your email address.'
  if (!emailPattern.test(form.email.trim())) return 'Enter a valid email address.'
  return ''
})

const passwordError = computed(() => {
  if (!touched.password && !submitted.value) return ''
  if (!form.password) return 'Enter your password.'
  return ''
})

const redirectTo = computed(() => {
  const value = route.query.redirect
  if (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//')) {
    return value
  }
  return '/profile'
})

const registerTarget = computed(() => {
  const value = route.query.redirect
  if (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//')) {
    return { name: 'register', query: { redirect: value } }
  }
  return { name: 'register' }
})

async function submit(): Promise<void> {
  submitted.value = true
  if (emailError.value || passwordError.value) return

  const ok = await auth.login({ email: form.email.trim(), password: form.password })
  if (ok) {
    await router.push(redirectTo.value)
  }
}
</script>

<template>
  <AuthLayout
    eyebrow="Welcome back"
    title="Sign in to Shortcut"
    description="Pick up where you left off — your listings, matches and messages are waiting."
  >
    <form class="space-y-5" novalidate @submit.prevent="submit">
      <FormField
        v-slot="{ hintId, errorId, invalid }"
        label="Email"
        field-id="login-email"
        :error="emailError"
        hint="The address you registered with."
        required
      >
        <BaseInput
          id="login-email"
          v-model="form.email"
          type="email"
          autocomplete="email"
          placeholder="you@company.com"
          :invalid="invalid"
          :aria-describedby="describedBy(hintId, errorId)"
          @blur="touched.email = true"
        />
      </FormField>

      <FormField
        v-slot="{ hintId, errorId, invalid }"
        label="Password"
        field-id="login-password"
        :error="passwordError"
        required
      >
        <BaseInput
          id="login-password"
          v-model="form.password"
          type="password"
          autocomplete="current-password"
          placeholder="Your password"
          :invalid="invalid"
          :aria-describedby="describedBy(hintId, errorId)"
          @blur="touched.password = true"
        />
      </FormField>

      <div class="sr-only" aria-live="polite" aria-atomic="true">{{ auth.error ?? '' }}</div>
      <Transition name="fade">
        <Toast v-if="auth.error" :message="auth.error" tone="error" />
      </Transition>

      <BaseButton type="submit" size="lg" block :loading="auth.loading">
        {{ auth.loading ? 'Signing in…' : 'Sign in' }}
      </BaseButton>

      <p class="text-center text-xs leading-relaxed text-muted">
        Sessions are protected with httpOnly cookies. We never store your password in the browser.
      </p>
    </form>

    <template #footer>
      New to Shortcut?
      <RouterLink
        :to="registerTarget"
        class="font-semibold text-brand-strong underline decoration-brand/40 underline-offset-4 transition-colors hover:text-brand dark:text-brand"
      >
        Create an account
      </RouterLink>
    </template>
  </AuthLayout>
</template>
