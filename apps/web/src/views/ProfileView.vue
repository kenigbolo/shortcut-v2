<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import BaseButton from '@/components/BaseButton.vue'
import BaseCard from '@/components/BaseCard.vue'
import BaseInput from '@/components/BaseInput.vue'
import CountrySelect from '@/components/CountrySelect.vue'
import FormField from '@/components/FormField.vue'
import ProfileCompleteness, {
  type CompletenessItem,
} from '@/components/ProfileCompleteness.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import Toast from '@/components/Toast.vue'
import { useUnsavedChangesGuard } from '@/composables/useUnsavedChanges'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'
import {
  ROLE_LABELS,
  type AccountRole,
  type Me,
  type ProfilePatch,
} from '@/types/api'
import { COUNTRY_NAMES } from '@/utils/countries'
import { describedBy, initialsFrom } from '@/utils/format'
import {
  PHONE_ERROR,
  PHONE_HINT,
  formatPhone,
  isValidPhone,
  normalizePhone,
} from '@/utils/phone'

interface FormState {
  firstName: string
  lastName: string
  phone: string
  country: string
  company: string
  companyName: string
  companyAddress: string
}

type FieldKey = keyof FormState

const profileStore = useProfileStore()
const auth = useAuthStore()

// Never render a profile that belongs to somebody else: the store is cleared
// on logout and on session expiry, this is the second line of defence.
const me = computed(() => {
  const current = profileStore.me
  if (!current) return null
  return current.id === auth.user?.id ? current : null
})
const role = computed<AccountRole>(() => me.value?.role ?? auth.user?.role ?? 'CARGO_OWNER')
const roleLabel = computed(() => ROLE_LABELS[role.value])
const isShipOwner = computed(() => role.value === 'SHIP_OWNER')

const fullName = computed(() => {
  const profile = me.value?.profile
  return [profile?.firstName, profile?.lastName].filter(Boolean).join(' ').trim()
})

const displayName = computed(() => {
  const full = fullName.value
  return full || me.value?.username || 'Your profile'
})

const avatar = computed(() => {
  const profile = me.value?.profile
  const hasName = Boolean(profile?.firstName || profile?.lastName)
  return hasName
    ? initialsFrom(profile?.firstName, profile?.lastName)
    : initialsFrom(me.value?.username)
})

const emptyForm = (): FormState => ({
  firstName: '',
  lastName: '',
  phone: '',
  country: '',
  company: '',
  companyName: '',
  companyAddress: '',
})

function toForm(user: Me | null): FormState {
  const profile = user?.profile
  return {
    firstName: profile?.firstName ?? '',
    lastName: profile?.lastName ?? '',
    phone: formatPhone(profile?.phone ?? ''),
    country: profile?.country ?? '',
    company: profile?.company ?? '',
    companyName: profile?.companyName ?? '',
    companyAddress: profile?.companyAddress ?? '',
  }
}

const form = reactive<FormState>(emptyForm())
const baseline = ref<FormState>(emptyForm())
const touched = reactive<Record<FieldKey, boolean>>({
  firstName: false,
  lastName: false,
  phone: false,
  country: false,
  company: false,
  companyName: false,
  companyAddress: false,
})
const submitted = ref(false)
const success = ref('')

function hydrate(user: Me | null): void {
  const next = toForm(user)
  Object.assign(form, next)
  baseline.value = { ...next }
  submitted.value = false
  touched.firstName = false
  touched.lastName = false
  touched.phone = false
  touched.country = false
  touched.company = false
  touched.companyName = false
  touched.companyAddress = false
}

watch(me, (value) => hydrate(value), { immediate: true })

onMounted(() => {
  // The auth store already holds the full `/users/me` payload after the
  // session probe — do not ask the API for the very same data again.
  if (profileStore.me?.id === auth.user?.id) return
  if (auth.hydrated && auth.user) {
    profileStore.hydrate(auth.user)
    return
  }
  void profileStore.fetchMe()
})

const dirty = computed(() =>
  (Object.keys(form) as FieldKey[]).some(
    (key) => comparable(key, form[key]) !== comparable(key, baseline.value[key]),
  ),
)

function comparable(key: FieldKey, value: string): string {
  // Grouping spaces are decoration: blurring the phone field must not look
  // like an unsaved edit when the number itself has not changed.
  return key === 'phone' ? normalizePhone(value) : value.trim()
}

const errors = computed<Partial<Record<FieldKey, string>>>(() => {
  const next: Partial<Record<FieldKey, string>> = {}
  if (!form.firstName.trim()) next.firstName = 'First name is required.'
  if (!form.lastName.trim()) next.lastName = 'Last name is required.'
  if (!isValidPhone(form.phone)) {
    next.phone = PHONE_ERROR
  }
  if (form.companyName.trim().length > 120) next.companyName = 'Keep the company name under 120 characters.'
  return next
})

function showError(key: FieldKey): string {
  if (!touched[key] && !submitted.value) return ''
  return errors.value[key] ?? ''
}

/**
 * Exactly what the public profile endpoint exposes to counterparties:
 * username, role, verification, name, country and company. Phone numbers and
 * registered addresses are deliberately absent.
 */
const ratingLabel = computed(() => {
  const rating = me.value?.rating
  if (!rating || rating.count === 0) return 'No ratings yet'
  const noun = rating.count === 1 ? 'rating' : 'ratings'
  return `${rating.average} / 5 · ${rating.count} ${noun}`
})

const publicRows = computed(() => {
  const profile = me.value?.profile
  const rows = [
    { label: 'Username', value: me.value?.username },
    { label: 'Name', value: fullName.value || undefined },
    { label: 'Country', value: profile?.country },
    { label: 'Company', value: profile?.company },
  ]
  if (isShipOwner.value) {
    rows.push({ label: 'Registered company', value: profile?.companyName })
  }
  rows.push({ label: 'Role', value: roleLabel.value })
  rows.push({ label: 'Rating', value: ratingLabel.value })
  rows.push({ label: 'Verification', value: me.value?.verified ? 'Verified' : 'Pending' })
  return rows
})

/** Details that are never part of the public profile. */
const privateRows = computed(() => {
  const profile = me.value?.profile
  const rows = [
    { label: 'Email', value: me.value?.email },
    {
      label: 'Phone',
      value: profile?.phone ? formatPhone(profile.phone) : undefined,
    },
  ]
  if (isShipOwner.value) {
    rows.push({ label: 'Registered address', value: profile?.companyAddress ?? undefined })
  }
  return rows
})

const memberSince = computed(() => {
  const created = me.value?.createdAt
  if (!created) return null
  const date = new Date(created)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(date)
})

/**
 * What a complete public-facing profile needs. Ship owners also need their
 * registered company name because counterparties use it on contracts.
 */
const completenessItems = computed<CompletenessItem[]>(() => {
  const profile = me.value?.profile
  const items: CompletenessItem[] = [
    { label: 'Full name', done: Boolean(profile?.firstName && profile?.lastName) },
    { label: 'Company', done: Boolean(profile?.company?.trim()) },
    { label: 'Country', done: Boolean(profile?.country?.trim()) },
    { label: 'Phone', done: Boolean(profile?.phone?.trim()) },
  ]
  if (isShipOwner.value) {
    items.push({
      label: 'Registered company',
      done: Boolean(profile?.companyName?.trim()),
    })
  }
  return items
})

const publicProfileLink = computed(() =>
  me.value ? { name: 'public-profile', params: { id: me.value.id } } : { name: 'home' },
)

function valueOrDash(value: string | null | undefined): string {
  return value && value.trim() ? value : 'Not provided'
}

useUnsavedChangesGuard(() => dirty.value)

async function save(): Promise<void> {
  if (!dirty.value || profileStore.saving) return
  submitted.value = true
  success.value = ''
  if (Object.values(errors.value).some(Boolean)) return

  const storedPhone = me.value?.profile?.phone ?? ''
  const phoneChanged = normalizePhone(form.phone) !== normalizePhone(storedPhone)

  const patch: ProfilePatch = {
    firstName: form.firstName.trim(),
    lastName: form.lastName.trim(),
    country: form.country.trim(),
    company: form.company.trim(),
  }
  // Only include the phone when it actually changed: an untouched null must
  // not be rewritten to an empty string by an unrelated save.
  if (phoneChanged) {
    patch.phone = formatPhone(form.phone)
  }
  // The API rejects company fields for cargo owners and brokers, so they are
  // only ever sent for ship owners.
  if (isShipOwner.value) {
    patch.companyName = form.companyName.trim()
    patch.companyAddress = form.companyAddress.trim()
  }

  const ok = await profileStore.updateProfile(patch)
  if (ok && profileStore.me) {
    success.value = 'Profile updated.'
    hydrate(profileStore.me)
    // Keep the session payload in sync with the saved profile.
    auth.setUser(profileStore.me)
  }
}

function cancel(): void {
  hydrate(me.value)
  success.value = ''
  submitted.value = false
}

function retry(): void {
  void profileStore.fetchMe()
}

function onPhoneBlur(): void {
  form.phone = formatPhone(form.phone)
  touched.phone = true
}
</script>

<template>
  <section class="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
    <div class="flex flex-col gap-2">
      <p class="text-xs font-semibold uppercase tracking-[0.16em] text-brand-strong dark:text-brand">
        Account
      </p>
      <h1 tabindex="-1" class="text-3xl font-bold tracking-[-0.03em] text-body sm:text-4xl">
        Your profile
      </h1>
      <p class="max-w-2xl text-sm leading-relaxed text-muted">
        Keep your details current so counterparties know exactly who they are dealing with.
      </p>
    </div>

    <div v-if="profileStore.loading && !me" class="mt-8 space-y-4">
      <BaseCard padding="lg">
        <div class="flex items-center gap-4">
          <SkeletonBlock width="4rem" height="4rem" rounded="1rem" />
          <div class="flex-1 space-y-2">
            <SkeletonBlock width="40%" height="1.2rem" />
            <SkeletonBlock width="28%" height="0.8rem" />
          </div>
        </div>
      </BaseCard>
      <BaseCard padding="lg">
        <div class="grid gap-4 sm:grid-cols-2">
          <SkeletonBlock v-for="n in 6" :key="n" height="3rem" />
        </div>
      </BaseCard>
    </div>

    <div v-else-if="!me" class="mt-8">
      <BaseCard padding="lg">
        <Transition name="fade">
          <Toast
            v-if="profileStore.error"
            :message="profileStore.error"
            tone="error"
            class="mb-5"
          />
        </Transition>
        <h2 class="text-lg font-bold text-body">We could not load your profile.</h2>
        <p class="mt-1 text-sm text-muted">Check your connection, then try again.</p>
        <BaseButton class="mt-5" :loading="profileStore.loading" @click="retry">
          Try again
        </BaseButton>
      </BaseCard>
    </div>

    <template v-else>
      <BaseCard padding="lg" class="mt-8 overflow-hidden">
        <div class="flex flex-col gap-5 sm:flex-row sm:items-center">
          <span
            class="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-sea text-2xl font-bold tracking-[-0.04em] text-brand shadow-card"
            aria-hidden="true"
          >
            {{ avatar }}
          </span>

          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="truncate text-2xl font-bold tracking-[-0.03em] text-body">
                {{ displayName }}
              </h2>
              <span
                v-if="me.verified"
                class="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-[11px] font-semibold text-success"
              >
                <svg
                  class="h-3 w-3"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.4"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="m5 13 4 4L19 7" />
                </svg>
                Verified
              </span>
              <span
                v-else
                class="inline-flex items-center gap-1 rounded-full border border-hairline bg-surface-soft px-2.5 py-1 text-[11px] font-semibold text-muted"
              >
                Verification pending
              </span>
            </div>

            <p class="mt-1 truncate text-sm text-muted">@{{ me.username }} · {{ me.email }}</p>

            <div class="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span
                class="inline-flex items-center rounded-full bg-brand-soft px-2.5 py-1 font-semibold text-brand-strong dark:text-brand"
              >
                {{ roleLabel }}
              </span>
              <span v-if="memberSince">Member since {{ memberSince }}</span>
            </div>
          </div>

          <div class="hidden shrink-0 sm:block">
            <span
              class="inline-flex items-center gap-2 rounded-xl border border-hairline bg-surface-soft px-3 py-2 text-xs font-medium text-muted"
            >
              <span class="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" />
              Signed in
            </span>
          </div>
        </div>
      </BaseCard>

      <BaseCard padding="lg" class="mt-4">
        <ProfileCompleteness :items="completenessItems" />
      </BaseCard>

      <div class="mt-4 grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
        <BaseCard padding="lg" class="lg:order-1">
          <div class="flex items-start justify-between gap-4">
            <div>
              <h3 class="text-lg font-bold tracking-[-0.02em] text-body">Edit details</h3>
              <p class="mt-1 text-sm text-muted">
                Changes are saved to your {{ roleLabel.toLowerCase() }} profile.
              </p>
            </div>
            <span
              v-if="dirty"
              class="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand-strong dark:text-brand"
            >
              <span class="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" />
              Unsaved changes
            </span>
          </div>

          <Transition name="fade">
            <Toast v-if="success" class="mt-5" :message="success" tone="success" dismissible @dismiss="success = ''" />
          </Transition>
          <Transition name="fade">
            <Toast v-if="profileStore.error" class="mt-5" :message="profileStore.error" tone="error" />
          </Transition>

          <form class="mt-6 space-y-5" novalidate @submit.prevent="save">
            <div class="grid gap-4 sm:grid-cols-2">
              <FormField
                v-slot="{ hintId, errorId, invalid }"
                label="First name"
                field-id="profile-first-name"
                :error="showError('firstName')"
                required
              >
                <BaseInput
                  id="profile-first-name"
                  v-model="form.firstName"
                  autocomplete="given-name"
                  :invalid="invalid"
                  :aria-describedby="describedBy(hintId, errorId)"
                  @blur="touched.firstName = true"
                />
              </FormField>

              <FormField
                v-slot="{ hintId, errorId, invalid }"
                label="Last name"
                field-id="profile-last-name"
                :error="showError('lastName')"
                required
              >
                <BaseInput
                  id="profile-last-name"
                  v-model="form.lastName"
                  autocomplete="family-name"
                  :invalid="invalid"
                  :aria-describedby="describedBy(hintId, errorId)"
                  @blur="touched.lastName = true"
                />
              </FormField>

              <FormField
                v-slot="{ hintId, errorId, invalid }"
                label="Phone"
                field-id="profile-phone"
                :error="showError('phone')"
                :hint="PHONE_HINT"
                optional
              >
                <BaseInput
                  id="profile-phone"
                  v-model="form.phone"
                  type="tel"
                  inputmode="tel"
                  autocomplete="tel"
                  placeholder="+351 912 345 678"
                  :invalid="invalid"
                  :aria-describedby="describedBy(hintId, errorId)"
                  @blur="onPhoneBlur"
                />
              </FormField>

              <FormField
                v-slot="{ hintId, errorId, invalid }"
                label="Country"
                field-id="profile-country"
                :error="showError('country')"
                hint="Search the EU, UK, Norway, Turkey or Morocco."
                optional
              >
                <CountrySelect
                  id="profile-country"
                  v-model="form.country"
                  :options="COUNTRY_NAMES"
                  :invalid="invalid"
                  :aria-describedby="describedBy(hintId, errorId)"
                  @blur="touched.country = true"
                />
              </FormField>
            </div>

            <div class="border-t border-hairline pt-5">
              <h4 class="text-sm font-bold text-body">Company</h4>
              <p class="mt-1 text-xs text-muted">
                {{
                  isShipOwner
                    ? 'Ship owners can show both a trading name and a registered company.'
                    : 'Add the company or trading name counterparties will recognise.'
                }}
              </p>

              <div class="mt-4 grid gap-4 sm:grid-cols-2">
                <FormField
                  v-slot="{ hintId, errorId, invalid }"
                  label="Company"
                  field-id="profile-company"
                  :error="showError('company')"
                  optional
                  :class="isShipOwner ? '' : 'sm:col-span-2'"
                >
                  <BaseInput
                    id="profile-company"
                    v-model="form.company"
                    autocomplete="organization"
                    placeholder="Trading name"
                    :invalid="invalid"
                    :aria-describedby="describedBy(hintId, errorId)"
                    @blur="touched.company = true"
                  />
                </FormField>

                <template v-if="isShipOwner">
                  <FormField
                    v-slot="{ hintId, errorId, invalid }"
                    label="Company name"
                    field-id="profile-company-name"
                    :error="showError('companyName')"
                    optional
                  >
                    <BaseInput
                      id="profile-company-name"
                      v-model="form.companyName"
                      autocomplete="organization"
                      placeholder="Registered company name"
                      :invalid="invalid"
                      :aria-describedby="describedBy(hintId, errorId)"
                      @blur="touched.companyName = true"
                    />
                  </FormField>

                  <FormField
                    v-slot="{ hintId, errorId }"
                    label="Company address"
                    field-id="profile-company-address"
                    optional
                  >
                    <BaseInput
                      id="profile-company-address"
                      v-model="form.companyAddress"
                      autocomplete="street-address"
                      placeholder="Street, city, postal code"
                      :aria-describedby="describedBy(hintId, errorId)"
                      @blur="touched.companyAddress = true"
                    />
                  </FormField>
                </template>
              </div>
            </div>

            <div class="flex flex-col-reverse gap-3 border-t border-hairline pt-5 sm:flex-row sm:items-center sm:justify-end">
              <BaseButton variant="ghost" :disabled="!dirty || profileStore.saving" @click="cancel">
                Reset
              </BaseButton>
              <BaseButton
                type="submit"
                :disabled="!dirty || profileStore.saving"
                :loading="profileStore.saving"
              >
                {{ profileStore.saving ? 'Saving…' : 'Save changes' }}
              </BaseButton>
            </div>
          </form>
        </BaseCard>

        <div class="space-y-4 lg:order-2">
          <BaseCard padding="lg">
            <div class="flex items-start justify-between gap-3">
              <h3 class="text-sm font-bold uppercase tracking-[0.12em] text-muted">
                Public profile
              </h3>
              <RouterLink
                :to="publicProfileLink"
                class="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-2 text-xs font-semibold text-brand-strong transition-colors hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-brand"
              >
                View public profile
                <svg
                  class="h-3.5 w-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M7 17 17 7M9 7h8v8" />
                </svg>
              </RouterLink>
            </div>
            <dl class="mt-4 divide-y divide-hairline">
              <div
                v-for="row in publicRows"
                :key="row.label"
                class="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0"
              >
                <dt class="text-sm text-muted">{{ row.label }}</dt>
                <dd class="max-w-[60%] text-right text-sm font-medium text-body">
                  {{ valueOrDash(row.value) }}
                </dd>
              </div>
            </dl>
            <p class="mt-4 rounded-xl border border-hairline bg-surface-soft p-3 text-xs leading-relaxed text-muted">
              This is what counterparties can see. Your email, phone number and registered address
              stay private.
            </p>
          </BaseCard>

          <BaseCard padding="lg">
            <h3 class="text-sm font-bold uppercase tracking-[0.12em] text-muted">Private details</h3>
            <dl class="mt-4 space-y-3 text-sm">
              <div
                v-for="row in privateRows"
                :key="row.label"
                class="flex items-center justify-between gap-4"
              >
                <dt class="text-muted">{{ row.label }}</dt>
                <dd class="max-w-[60%] truncate text-right font-medium text-body">
                  {{ valueOrDash(row.value) }}
                </dd>
              </div>
              <div v-if="memberSince" class="flex items-center justify-between gap-4">
                <dt class="text-muted">Member since</dt>
                <dd class="font-medium text-body">{{ memberSince }}</dd>
              </div>
            </dl>
            <p class="mt-4 text-xs leading-relaxed text-muted">
              Only you can see these details. Email and username changes are handled by support during
              v2.0.
            </p>
          </BaseCard>
        </div>
      </div>
    </template>
  </section>
</template>
