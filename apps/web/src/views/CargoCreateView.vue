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
import { useCargoStore } from '@/stores/cargo'
import { usePortsStore } from '@/stores/ports'
import { CARGO_TYPES } from '@/types/api'
import { describedBy } from '@/utils/format'
import {
  emptyCargoForm,
  toCreatePayload,
  validateCargoForm,
  type CargoFormField,
  type CargoFormState,
} from '@/utils/cargoForm'
import type { SelectOption } from '@/types/ui'

const router = useRouter()
const cargoStore = useCargoStore()
const portsStore = usePortsStore()

const form = reactive<CargoFormState>(emptyCargoForm())
const submitted = ref(false)
const touched = reactive<Record<CargoFormField, boolean>>({
  weight: false,
  volume: false,
  density: false,
  type: false,
  presentPortId: false,
  destinationPortId: false,
  arrivalDate: false,
  description: false,
})

const errors = computed(() => validateCargoForm(form, 'create'))
const typeOptions: SelectOption[] = CARGO_TYPES.map((value) => ({
  value,
  label: value
    .toLowerCase()
    .split('_')
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
    .join(' '),
}))

function showError(field: CargoFormField): string {
  if (!touched[field] && !submitted.value) return ''
  return errors.value[field] ?? ''
}

async function save(): Promise<void> {
  submitted.value = true
  if (Object.values(errors.value).some(Boolean) || cargoStore.loading) return

  const created = await cargoStore.create(toCreatePayload(form))
  if (created) await router.push(`/cargos/${created.id}`)
}

onMounted(() => {
  void portsStore.fetchPorts(100)
})
</script>

<template>
  <section class="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
    <RouterLink
      to="/cargos"
      class="inline-flex min-h-11 items-center gap-2 rounded-xl text-sm font-semibold text-muted transition-colors hover:text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M19 12H5m6 6-6-6 6-6" />
      </svg>
      Back to cargo
    </RouterLink>

    <div class="mt-6 flex flex-col gap-2">
      <p class="text-xs font-semibold uppercase tracking-[0.16em] text-brand-strong dark:text-brand">
        New listing
      </p>
      <h1 tabindex="-1" class="text-3xl font-bold tracking-[-0.03em] text-body sm:text-4xl">
        Post cargo
      </h1>
      <p class="max-w-2xl text-sm leading-relaxed text-muted">
        Describe the load and the route. You can edit or cancel the listing at any time.
      </p>
    </div>

    <BaseCard padding="lg" class="mt-8">
      <Transition name="fade">
        <Toast v-if="cargoStore.error" class="mb-6" :message="cargoStore.error" tone="error" />
      </Transition>

      <form class="space-y-6" novalidate @submit.prevent="save">
        <div class="grid gap-5 sm:grid-cols-2">
          <FormField
            v-slot="{ hintId, errorId, invalid }"
            label="Weight"
            field-id="cargo-weight"
            :error="showError('weight')"
            hint="Tonnes, e.g. 120.500"
            required
          >
            <BaseInput
              id="cargo-weight"
              v-model="form.weight"
              type="text"
              inputmode="decimal"
              placeholder="120.500"
              :invalid="invalid"
              :aria-describedby="describedBy(hintId, errorId)"
              @blur="touched.weight = true"
            />
          </FormField>

          <FormField
            v-slot="{ hintId, errorId, invalid }"
            label="Volume"
            field-id="cargo-volume"
            :error="showError('volume')"
            hint="Cubic metres"
            optional
          >
            <BaseInput
              id="cargo-volume"
              v-model="form.volume"
              type="text"
              inputmode="decimal"
              placeholder="40"
              :invalid="invalid"
              :aria-describedby="describedBy(hintId, errorId)"
              @blur="touched.volume = true"
            />
          </FormField>

          <FormField
            v-slot="{ hintId, errorId, invalid }"
            label="Density"
            field-id="cargo-density"
            :error="showError('density')"
            hint="kg per cubic metre"
            optional
          >
            <BaseInput
              id="cargo-density"
              v-model="form.density"
              type="text"
              inputmode="decimal"
              placeholder="3.012"
              :invalid="invalid"
              :aria-describedby="describedBy(hintId, errorId)"
              @blur="touched.density = true"
            />
          </FormField>

          <FormField
            v-slot="{ hintId, errorId, invalid }"
            label="Cargo type"
            field-id="cargo-type"
            :error="showError('type')"
            required
          >
            <BaseSelect
              id="cargo-type"
              v-model="form.type"
              :options="typeOptions"
              placeholder="Select a type"
              :invalid="invalid"
              :aria-describedby="describedBy(hintId, errorId)"
              @blur="touched.type = true"
            />
          </FormField>

          <FormField
            v-slot="{ errorId }"
            label="Arrival date"
            field-id="cargo-arrival-date"
            :error="showError('arrivalDate')"
            hint="Expected arrival at the destination"
            required
          >
            <BaseInput
              id="cargo-arrival-date"
              v-model="form.arrivalDate"
              type="date"
              :aria-describedby="describedBy(undefined, errorId)"
              @blur="touched.arrivalDate = true"
            />
          </FormField>
        </div>

        <div class="grid gap-5 sm:grid-cols-2">
          <div>
            <PortSelect
              id="cargo-origin-port"
              label="Origin port"
              :model-value="form.presentPortId"
              :ports="portsStore.ports"
              :placeholder="portsStore.loading ? 'Loading ports…' : 'Select a port'"
              :invalid="Boolean(showError('presentPortId'))"
              :aria-describedby="
                showError('presentPortId') ? 'cargo-origin-port-error' : undefined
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
              id="cargo-origin-port-error"
              class="mt-2 text-sm font-medium text-danger"
              role="alert"
            >
              {{ showError('presentPortId') }}
            </p>
          </div>

          <div>
            <PortSelect
              id="cargo-destination-port"
              label="Destination port"
              :model-value="form.destinationPortId"
              :ports="portsStore.ports"
              :placeholder="portsStore.loading ? 'Loading ports…' : 'Select a port'"
              :invalid="Boolean(showError('destinationPortId'))"
              :aria-describedby="
                showError('destinationPortId') ? 'cargo-destination-port-error' : undefined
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
              id="cargo-destination-port-error"
              class="mt-2 text-sm font-medium text-danger"
              role="alert"
            >
              {{ showError('destinationPortId') }}
            </p>
          </div>
        </div>

        <FormField
          v-slot="{ hintId, errorId, invalid }"
          label="Description"
          field-id="cargo-description"
          :error="showError('description')"
          hint="Handling notes, packaging or delivery requirements. Up to 2000 characters."
          optional
        >
          <textarea
            id="cargo-description"
            v-model="form.description"
            rows="4"
            maxlength="2100"
            class="min-h-28 w-full rounded-xl border border-hairline bg-surface px-4 py-3 text-base text-body placeholder:text-muted focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15"
            :aria-invalid="invalid || undefined"
            :aria-describedby="describedBy(hintId, errorId)"
            @blur="touched.description = true"
          />
        </FormField>

        <div class="flex flex-col-reverse gap-3 border-t border-hairline pt-5 sm:flex-row sm:items-center sm:justify-end">
          <RouterLink
            to="/cargos"
            class="inline-flex min-h-11 items-center justify-center rounded-xl px-5 text-sm font-semibold text-body transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            Discard
          </RouterLink>
          <BaseButton type="submit" :loading="cargoStore.loading">
            {{ cargoStore.loading ? 'Posting…' : 'Post cargo' }}
          </BaseButton>
        </div>
      </form>
    </BaseCard>
  </section>
</template>
