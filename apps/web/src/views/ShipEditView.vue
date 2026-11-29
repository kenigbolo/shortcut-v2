<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import BaseButton from '@/components/BaseButton.vue'
import BaseCard from '@/components/BaseCard.vue'
import BaseInput from '@/components/BaseInput.vue'
import BaseSelect from '@/components/BaseSelect.vue'
import FormField from '@/components/FormField.vue'
import PortSelect from '@/components/PortSelect.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import Toast from '@/components/Toast.vue'
import { useAuthStore } from '@/stores/auth'
import { usePortsStore } from '@/stores/ports'
import { useShipStore } from '@/stores/ship'
import { SHIP_TYPES, type Ship } from '@/types/api'
import type { SelectOption } from '@/types/ui'
import { describedBy } from '@/utils/format'
import {
  emptyShipForm,
  shipFormFromShip,
  toUpdatePayload,
  validateShipForm,
  type ShipFormField,
  type ShipFormState,
} from '@/utils/shipForm'

const route = useRoute()
const router = useRouter()
const shipStore = useShipStore()
const portsStore = usePortsStore()
const auth = useAuthStore()

const id = computed(() => String(route.params.id))
const listing = computed(() =>
  shipStore.current?.id === id.value ? shipStore.current : null,
)
const isOwner = computed(() => Boolean(auth.user && listing.value?.ownerId === auth.user.id))

const form = reactive<ShipFormState>(emptyShipForm())
const baseline = ref<ShipFormState>(emptyShipForm())
const submitted = ref(false)
const cancelError = ref<string | null>(null)
const ready = ref(false)
const touched = reactive<Record<ShipFormField, boolean>>({
  grossTonne: false,
  deadWeight: false,
  imo: false,
  type: false,
  presentPortId: false,
  destinationPortId: false,
  departureDate: false,
  availableSpace: false,
  price: false,
})

const errors = computed(() => validateShipForm(form, 'edit'))
const typeOptions: SelectOption[] = SHIP_TYPES.map((value) => ({
  value,
  label: value
    .toLowerCase()
    .split('_')
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
    .join(' '),
}))

function hydrate(ship: Ship): void {
  const next = shipFormFromShip(ship)
  Object.assign(form, next)
  baseline.value = next
  submitted.value = false
  for (const key of Object.keys(touched) as ShipFormField[]) touched[key] = false
}

async function load(requestedId: string): Promise<void> {
  ready.value = false
  const loaded = await shipStore.fetchOne(requestedId)
  if (requestedId !== id.value) return
  if (loaded) hydrate(loaded)
  ready.value = true
}

function showError(field: ShipFormField): string {
  if (!touched[field] && !submitted.value) return ''
  return errors.value[field] ?? ''
}

function reset(): void {
  Object.assign(form, baseline.value)
  submitted.value = false
  for (const key of Object.keys(touched) as ShipFormField[]) touched[key] = false
}

async function save(): Promise<void> {
  submitted.value = true
  if (Object.values(errors.value).some(Boolean) || shipStore.loading) return

  const updated = await shipStore.update(id.value, toUpdatePayload(form))
  if (updated) await router.push(`/ships/${updated.id}`)
}

async function cancel(): Promise<void> {
  if (!listing.value) return
  const confirmed = window.confirm(
    'Cancel this ship listing? It will no longer be visible to other members.',
  )
  if (!confirmed) return

  cancelError.value = null
  const updated = await shipStore.cancel(id.value)
  if (!updated) {
    cancelError.value = shipStore.error ?? 'Could not cancel this ship listing.'
    return
  }
  await router.push('/my-listings')
}

onMounted(() => {
  void load(id.value)
  void portsStore.fetchPorts(100)
})
</script>

<template>
  <section class="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
    <RouterLink
      to="/ships"
      class="inline-flex min-h-11 items-center gap-2 rounded-xl text-sm font-semibold text-muted transition-colors hover:text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M19 12H5m6 6-6-6 6-6" />
      </svg>
      Back to ships
    </RouterLink>

    <div v-if="!ready" class="mt-8 space-y-4">
      <BaseCard padding="lg">
        <SkeletonBlock width="35%" height="1rem" />
        <SkeletonBlock class="mt-5" width="70%" height="2rem" />
        <SkeletonBlock class="mt-8" width="100%" height="8rem" />
      </BaseCard>
    </div>

    <BaseCard v-else-if="shipStore.error && !listing" padding="lg" class="mt-8">
      <Toast :message="shipStore.error" tone="error" />
      <h1 class="mt-5 text-2xl font-bold text-body">We could not load this listing.</h1>
      <BaseButton class="mt-5" @click="load(id)">Try again</BaseButton>
    </BaseCard>

    <BaseCard v-else-if="!listing || !isOwner" padding="lg" class="mt-8">
      <h1 class="text-2xl font-bold text-body">
        {{ listing ? 'You can only edit your own ship listings.' : 'This listing is not available.' }}
      </h1>
      <p class="mt-2 text-sm text-muted">
        {{ listing ? 'Ask the owner to make changes instead.' : 'It may have been cancelled or removed.' }}
      </p>
      <RouterLink
        to="/ships"
        class="mt-5 inline-flex min-h-11 items-center rounded-xl bg-brand px-5 text-sm font-semibold text-ink"
      >
        Browse ships
      </RouterLink>
    </BaseCard>

    <template v-else-if="ready">
      <div class="mt-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p class="text-xs font-semibold uppercase tracking-[0.16em] text-brand-strong dark:text-brand">
            Edit listing
          </p>
          <h1 tabindex="-1" class="text-3xl font-bold tracking-[-0.03em] text-body sm:text-4xl">
            Edit capacity
          </h1>
          <p class="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            Update the vessel details or route, or cancel the listing altogether.
          </p>
        </div>
        <BaseButton variant="danger" :loading="shipStore.loading" @click="cancel">
          Cancel listing
        </BaseButton>
      </div>

      <BaseCard padding="lg" class="mt-8">
        <Transition name="fade">
          <Toast
            v-if="cancelError || shipStore.error"
            class="mb-6"
            :message="cancelError ?? shipStore.error ?? ''"
            tone="error"
            dismissible
            @dismiss="
              () => {
                cancelError = null
                shipStore.error = null
              }
            "
          />
        </Transition>

        <form class="space-y-6" novalidate @submit.prevent="save">
          <div class="grid gap-5 sm:grid-cols-2">
            <FormField
              v-slot="{ hintId, errorId, invalid }"
              label="Gross tonne"
              field-id="ship-gross-tonne"
              :error="showError('grossTonne')"
              hint="Gross tonnage, e.g. 25000.000"
              required
            >
              <BaseInput
                id="ship-gross-tonne"
                v-model="form.grossTonne"
                type="text"
                inputmode="decimal"
                :invalid="invalid"
                :aria-describedby="describedBy(hintId, errorId)"
                @blur="touched.grossTonne = true"
              />
            </FormField>

            <FormField
              v-slot="{ hintId, errorId, invalid }"
              label="Dead weight"
              field-id="ship-dead-weight"
              :error="showError('deadWeight')"
              hint="DWT in tonnes; cannot be below available space"
              required
            >
              <BaseInput
                id="ship-dead-weight"
                v-model="form.deadWeight"
                type="text"
                inputmode="decimal"
                :invalid="invalid"
                :aria-describedby="describedBy(hintId, errorId)"
                @blur="touched.deadWeight = true"
              />
            </FormField>

            <FormField
              v-slot="{ hintId, errorId, invalid }"
              label="Available space"
              field-id="ship-available-space"
              :error="showError('availableSpace')"
              hint="Cannot exceed dead weight"
              required
            >
              <BaseInput
                id="ship-available-space"
                v-model="form.availableSpace"
                type="text"
                inputmode="decimal"
                :invalid="invalid"
                :aria-describedby="describedBy(hintId, errorId)"
                @blur="touched.availableSpace = true"
              />
            </FormField>

            <FormField
              v-slot="{ hintId, errorId, invalid }"
              label="Ship type"
              field-id="ship-type"
              :error="showError('type')"
              required
            >
              <BaseSelect
                id="ship-type"
                v-model="form.type"
                :options="typeOptions"
                :invalid="invalid"
                :aria-describedby="describedBy(hintId, errorId)"
                @blur="touched.type = true"
              />
            </FormField>

            <FormField
              v-slot="{ hintId, errorId, invalid }"
              label="Departure date"
              field-id="ship-departure-date"
              :error="showError('departureDate')"
              hint="Past dates are allowed on existing listings."
              required
            >
              <BaseInput
                id="ship-departure-date"
                v-model="form.departureDate"
                type="date"
                :invalid="invalid"
                :aria-describedby="describedBy(hintId, errorId)"
                @blur="touched.departureDate = true"
              />
            </FormField>

            <FormField
              v-slot="{ hintId, errorId, invalid }"
              label="IMO number"
              field-id="ship-imo"
              :error="showError('imo')"
              hint="Leave blank to clear"
              optional
            >
              <BaseInput
                id="ship-imo"
                v-model="form.imo"
                type="text"
                :invalid="invalid"
                :aria-describedby="describedBy(hintId, errorId)"
                @blur="touched.imo = true"
              />
            </FormField>

            <FormField
              v-slot="{ hintId, errorId, invalid }"
              label="Asking price"
              field-id="ship-price"
              :error="showError('price')"
              hint="Leave blank to clear; zero or greater"
              optional
            >
              <BaseInput
                id="ship-price"
                v-model="form.price"
                type="text"
                inputmode="decimal"
                :invalid="invalid"
                :aria-describedby="describedBy(hintId, errorId)"
                @blur="touched.price = true"
              />
            </FormField>
          </div>

          <div class="grid gap-5 sm:grid-cols-2">
            <div>
              <PortSelect
                id="ship-current-port"
                label="Current port"
                :model-value="form.presentPortId"
                :ports="portsStore.ports"
                :invalid="Boolean(showError('presentPortId'))"
                :aria-describedby="
                  showError('presentPortId') ? 'ship-current-port-error' : undefined
                "
                @update:model-value="(value) => (form.presentPortId = value)"
                @blur="touched.presentPortId = true"
              />
              <p
                v-if="showError('presentPortId')"
                id="ship-current-port-error"
                class="mt-2 text-sm font-medium text-danger"
                role="alert"
              >
                {{ showError('presentPortId') }}
              </p>
            </div>

            <div>
              <PortSelect
                id="ship-destination-port"
                label="Destination port"
                :model-value="form.destinationPortId"
                :ports="portsStore.ports"
                :invalid="Boolean(showError('destinationPortId'))"
                :aria-describedby="
                  showError('destinationPortId') ? 'ship-destination-port-error' : undefined
                "
                @update:model-value="(value) => (form.destinationPortId = value)"
                @blur="touched.destinationPortId = true"
              />
              <p
                v-if="showError('destinationPortId')"
                id="ship-destination-port-error"
                class="mt-2 text-sm font-medium text-danger"
                role="alert"
              >
                {{ showError('destinationPortId') }}
              </p>
            </div>
          </div>

          <div class="flex flex-col-reverse gap-3 border-t border-hairline pt-5 sm:flex-row sm:items-center sm:justify-end">
            <BaseButton type="button" variant="ghost" :disabled="shipStore.loading" @click="reset">
              Reset changes
            </BaseButton>
            <BaseButton type="submit" :loading="shipStore.loading">
              {{ shipStore.loading ? 'Saving…' : 'Save changes' }}
            </BaseButton>
          </div>
        </form>
      </BaseCard>
    </template>
  </section>
</template>
