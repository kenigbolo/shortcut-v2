<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import BaseButton from '@/components/BaseButton.vue'
import BaseCard from '@/components/BaseCard.vue'
import BaseInput from '@/components/BaseInput.vue'
import BaseSelect from '@/components/BaseSelect.vue'
import FormField from '@/components/FormField.vue'
import PortSelect from '@/components/PortSelect.vue'
import Toast from '@/components/Toast.vue'
import { usePortsStore } from '@/stores/ports'
import { useShipStore } from '@/stores/ship'
import { SHIP_TYPES } from '@/types/api'
import type { SelectOption } from '@/types/ui'
import { describedBy } from '@/utils/format'
import {
  emptyShipForm,
  toCreatePayload,
  validateShipForm,
  type ShipFormField,
  type ShipFormState,
} from '@/utils/shipForm'

const router = useRouter()
const shipStore = useShipStore()
const portsStore = usePortsStore()

const form = reactive<ShipFormState>(emptyShipForm())
const submitted = ref(false)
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

const errors = computed(() => validateShipForm(form, 'create'))
const typeOptions: SelectOption[] = SHIP_TYPES.map((value) => ({
  value,
  label: value
    .toLowerCase()
    .split('_')
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
    .join(' '),
}))

function showError(field: ShipFormField): string {
  if (!touched[field] && !submitted.value) return ''
  return errors.value[field] ?? ''
}

async function save(): Promise<void> {
  submitted.value = true
  if (Object.values(errors.value).some(Boolean) || shipStore.loading) return

  const created = await shipStore.create(toCreatePayload(form))
  if (created) await router.push(`/ships/${created.id}`)
}

onMounted(() => {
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

    <div class="mt-6 flex flex-col gap-2">
      <p class="text-xs font-semibold uppercase tracking-[0.16em] text-brand-strong dark:text-brand">
        New listing
      </p>
      <h1 tabindex="-1" class="text-3xl font-bold tracking-[-0.03em] text-body sm:text-4xl">
        Post capacity
      </h1>
      <p class="max-w-2xl text-sm leading-relaxed text-muted">
        Describe your vessel and the space available. You can edit or cancel the listing at any time.
      </p>
    </div>

    <BaseCard padding="lg" class="mt-8">
      <Transition name="fade">
        <Toast v-if="shipStore.error" class="mb-6" :message="shipStore.error" tone="error" />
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
              placeholder="25000.000"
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
            hint="DWT in tonnes, e.g. 40000.000"
            required
          >
            <BaseInput
              id="ship-dead-weight"
              v-model="form.deadWeight"
              type="text"
              inputmode="decimal"
              placeholder="40000.000"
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
            hint="Deadweight tonnes on offer; cannot exceed dead weight"
            required
          >
            <BaseInput
              id="ship-available-space"
              v-model="form.availableSpace"
              type="text"
              inputmode="decimal"
              placeholder="30000.000"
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
              placeholder="Select a type"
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
            hint="Expected departure; must be in the future"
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
            hint="Optional vessel identifier"
            optional
          >
            <BaseInput
              id="ship-imo"
              v-model="form.imo"
              type="text"
              placeholder="IMO 1234567"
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
            hint="Optional; zero or greater"
            optional
          >
            <BaseInput
              id="ship-price"
              v-model="form.price"
              type="text"
              inputmode="decimal"
              placeholder="9500"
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
              :placeholder="portsStore.loading ? 'Loading ports…' : 'Select a port'"
              :invalid="Boolean(showError('presentPortId'))"
              :aria-describedby="
                showError('presentPortId') ? 'ship-current-port-error' : undefined
              "
              @update:model-value="
                (value) => {
                  form.presentPortId = value
                  touched.presentPortId = true
                }
              "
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
              :placeholder="portsStore.loading ? 'Loading ports…' : 'Any destination'"
              :invalid="Boolean(showError('destinationPortId'))"
              :aria-describedby="
                showError('destinationPortId') ? 'ship-destination-port-error' : undefined
              "
              @update:model-value="
                (value) => {
                  form.destinationPortId = value
                  touched.destinationPortId = true
                }
              "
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
          <RouterLink
            to="/ships"
            class="inline-flex min-h-11 items-center justify-center rounded-xl px-5 text-sm font-semibold text-body transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            Discard
          </RouterLink>
          <BaseButton type="submit" :loading="shipStore.loading">
            {{ shipStore.loading ? 'Posting…' : 'Post capacity' }}
          </BaseButton>
        </div>
      </form>
    </BaseCard>
  </section>
</template>
