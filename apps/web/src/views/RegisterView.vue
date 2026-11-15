<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AuthLayout from '@/components/AuthLayout.vue'
import BaseButton from '@/components/BaseButton.vue'
import BaseInput from '@/components/BaseInput.vue'
import BaseSelect from '@/components/BaseSelect.vue'
import FormField from '@/components/FormField.vue'
import Toast from '@/components/Toast.vue'
import { useAuthStore } from '@/stores/auth'
import {
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  SIGNUP_ROLES,
  type Role,
} from '@/types/api'
import { describedBy } from '@/utils/format'
import type { SelectOption } from '@/types/ui'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const form = reactive({
  firstName: '',
  lastName: '',
  username: '',
  email: '',
  password: '',
  role: '',
  company: '',
})

const touched = reactive({
  firstName: false,
  lastName: false,
  username: false,
  email: false,
  password: false,
  role: false,
})

const submitted = ref(false)

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const usernamePattern = /^[a-zA-Z0-9_.-]+$/

onMounted(() => {
  auth.error = null
})

const roleOptions: SelectOption[] = SIGNUP_ROLES.map((role) => ({
  value: role,
  label: ROLE_LABELS[role],
}))

function isRole(value: string): value is Role {
  return (SIGNUP_ROLES as readonly string[]).includes(value)
}

const errors = computed<Record<keyof typeof touched, string>>(() => ({
  firstName:
    form.firstName.trim().length > 0
      ? ''
      : 'Enter your first name so counterparties know who they are dealing with.',
  lastName: form.lastName.trim().length > 0 ? '' : 'Enter your last name.',
  username: !form.username.trim()
    ? 'Choose a username.'
    : form.username.trim().length < 3
      ? 'Use at least 3 characters.'
      : !usernamePattern.test(form.username.trim())
        ? 'Use letters, numbers, dots, dashes or underscores only.'
        : '',
  email: !form.email.trim()
    ? 'Enter your email address.'
    : !emailPattern.test(form.email.trim())
      ? 'Enter a valid email address.'
      : '',
  password: !form.password
    ? 'Choose a password.'
    : form.password.length < 8
      ? 'Use at least 8 characters.'
      : '',
  role: isRole(form.role) ? '' : 'Choose the role that fits how you work.',
}))

function showError(field: keyof typeof touched): string {
  if (!touched[field] && !submitted.value) return ''
  return errors.value[field]
}

const roleHint = computed(() =>
  isRole(form.role)
    ? ROLE_DESCRIPTIONS[form.role]
    : 'You can only hold one primary role in Shortcut v2.',
)

const redirectTo = computed(() => {
  const value = route.query.redirect
  if (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//')) {
    return value
  }
  return '/profile'
})

const loginTarget = computed(() => {
  const value = route.query.redirect
  if (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//')) {
    return { name: 'login', query: { redirect: value } }
  }
  return { name: 'login' }
})

async function submit(): Promise<void> {
  submitted.value = true
  const hasErrors = Object.values(errors.value).some(Boolean)
  if (hasErrors || !isRole(form.role)) return

  const company = form.company.trim()
  const ok = await auth.register({
    email: form.email.trim(),
    username: form.username.trim(),
    password: form.password,
    role: form.role,
    profile: {
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      ...(company ? { company } : {}),
    },
  })

  if (ok) {
    await router.push(redirectTo.value)
  }
}
</script>

<template>
  <AuthLayout
    eyebrow="Join the market"
    title="Create your Shortcut account"
    description="One account, one role, and a shared view of capacity, cargo and emissions."
  >
    <form class="space-y-5" novalidate @submit.prevent="submit">
      <div class="grid gap-4 sm:grid-cols-2">
        <FormField
          v-slot="{ hintId, errorId, invalid }"
          label="First name"
          field-id="register-first-name"
          :error="showError('firstName')"
          required
        >
          <BaseInput
            id="register-first-name"
            v-model="form.firstName"
            autocomplete="given-name"
            placeholder="Ada"
            :invalid="invalid"
            :aria-describedby="describedBy(hintId, errorId)"
            @blur="touched.firstName = true"
          />
        </FormField>

        <FormField
          v-slot="{ hintId, errorId, invalid }"
          label="Last name"
          field-id="register-last-name"
          :error="showError('lastName')"
          required
        >
          <BaseInput
            id="register-last-name"
            v-model="form.lastName"
            autocomplete="family-name"
            placeholder="Lovelace"
            :invalid="invalid"
            :aria-describedby="describedBy(hintId, errorId)"
            @blur="touched.lastName = true"
          />
        </FormField>
      </div>

      <FormField
        v-slot="{ hintId, errorId, invalid }"
        label="Username"
        field-id="register-username"
        :error="showError('username')"
        hint="Visible to counterparties on your public profile."
        required
      >
        <BaseInput
          id="register-username"
          v-model="form.username"
          autocomplete="username"
          placeholder="ada.lovelace"
          :invalid="invalid"
          :aria-describedby="describedBy(hintId, errorId)"
          @blur="touched.username = true"
        />
      </FormField>

      <FormField
        v-slot="{ hintId, errorId, invalid }"
        label="Email"
        field-id="register-email"
        :error="showError('email')"
        required
      >
        <BaseInput
          id="register-email"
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
        field-id="register-password"
        :error="showError('password')"
        hint="At least 8 characters. Use a unique passphrase."
        required
      >
        <BaseInput
          id="register-password"
          v-model="form.password"
          type="password"
          autocomplete="new-password"
          placeholder="Create a password"
          :invalid="invalid"
          :aria-describedby="describedBy(hintId, errorId)"
          @blur="touched.password = true"
        />
      </FormField>

      <FormField
        v-slot="{ hintId, errorId, invalid }"
        label="I am a"
        field-id="register-role"
        :error="showError('role')"
        :hint="roleHint"
        required
      >
        <BaseSelect
          id="register-role"
          v-model="form.role"
          :options="roleOptions"
          placeholder="Choose your role"
          :invalid="invalid"
          :aria-describedby="describedBy(hintId, errorId)"
          @blur="touched.role = true"
        />
      </FormField>

      <FormField
        v-slot="{ hintId, errorId, invalid }"
        label="Company"
        field-id="register-company"
        hint="Optional for now — you can complete your company details later."
        optional
      >
        <BaseInput
          id="register-company"
          v-model="form.company"
          autocomplete="organization"
          placeholder="Company or trading name"
          :invalid="invalid"
          :aria-describedby="describedBy(hintId, errorId)"
        />
      </FormField>

      <div class="sr-only" aria-live="polite" aria-atomic="true">{{ auth.error ?? '' }}</div>
      <Transition name="fade">
        <Toast v-if="auth.error" :message="auth.error" tone="error" />
      </Transition>

      <BaseButton type="submit" size="lg" block :loading="auth.loading">
        {{ auth.loading ? 'Creating account…' : 'Create account' }}
      </BaseButton>

      <p class="text-center text-xs leading-relaxed text-muted">
        By continuing you agree to deal honestly and keep port, cargo and vessel data accurate.
      </p>
    </form>

    <template #footer>
      Already have an account?
      <RouterLink
        :to="loginTarget"
        class="font-semibold text-brand-strong underline decoration-brand/40 underline-offset-4 transition-colors hover:text-brand dark:text-brand"
      >
        Sign in
      </RouterLink>
    </template>
  </AuthLayout>
</template>
