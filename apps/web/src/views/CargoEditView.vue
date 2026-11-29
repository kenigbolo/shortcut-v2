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
import { useCargoStore } from '@/stores/cargo'
import { usePortsStore } from '@/stores/ports'
import { CARGO_TYPES, type Cargo } from '@/types/api'
import type { SelectOption } from '@/types/ui'
import { describedBy } from '@/utils/format'
import {
  cargoFormFromCargo,
  emptyCargoForm,
  toUpdatePayload,
  validateCargoForm,
  type CargoFormField,
  type CargoFormState,
} from '@/utils/cargoForm'

const route = useRoute()
const router = useRouter()
const cargoStore = useCargoStore()
const portsStore = usePortsStore()
const auth = useAuthStore()

const id = computed(() => String(route.params.id))
const listing = computed(() =>
  cargoStore.current?.id === id.value ? cargoStore.current : null,
)
const isOwner = computed(() => Boolean(auth.user && listing.value?.ownerId === auth.user.id))

const form = reactive<CargoFormState>(emptyCargoForm())
const baseline = ref<CargoFormState>(emptyCargoForm())
const submitted = ref(false)
const ready = ref(false)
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

const errors = computed(() => validateCargoForm(form, 'edit'))
const typeOptions: SelectOption[] = CARGO_TYPES.map((value) => ({
  value,
  label: value
    .toLowerCase()
    .split('_')
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
    .join(' '),
}))

function hydrate(cargo: Cargo): void {
  const next = cargoFormFromCargo(cargo)
  Object.assign(form, next)
  baseline.value = next
  submitted.value = false
  for (const key of Object.keys(touched) as CargoFormField[]) touched[key] = false
}

async function load(requestedId: string): Promise<void> {
  ready.value = false
  const loaded = await cargoStore.fetchOne(requestedId)
  if (requestedId !== id.value) return
  if (loaded) hydrate(loaded)
  ready.value = true
}

function showError(field: CargoFormField): string {
  if (!touched[field] && !submitted.value) return ''
  return errors.value[field] ?? ''
}

function reset(): void {
  Object.assign(form, baseline.value)
  submitted.value = false
  for (const key of Object.keys(touched) as CargoFormField[]) touched[key] = false
}

async function save(): Promise<void> {
  submitted.value = true
  if (Object.values(errors.value).some(Boolean) || cargoStore.loading) return

  const updated = await cargoStore.update(id.value, toUpdatePayload(form))
  if (updated) await router.push(`/cargos/${updated.id}`)
}

async function cancel(): Promise<void> {
  if (!listing.value) return
  const confirmed = window.confirm(
    'Cancel this cargo listing? It will no longer be visible to other members.',
  )
  if (!confirmed) return
  const updated = await cargoStore.cancel(id.value)
  if (updated) await router.push('/my-listings')
}

onMounted(() => {
  void load(id.value)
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

    <div v-if="!ready" class="mt-8 space-y-4">
      <BaseCard padding="lg">
        <SkeletonBlock width="35%" height="1rem" />
        <SkeletonBlock class="mt-5" width="70%" height="2rem" />
        <SkeletonBlock class="mt-8" width="100%" height="8rem" />
      </BaseCard>
    </div>

    <BaseCard v-else-if="cargoStore.error && !listing" padding="lg" class="mt-8">
      <Toast :message="cargoStore.error" tone="error" />
      <h1 class="mt-5 text-2xl font-bold text-body">We could not load this listing.</h1>
      <BaseButton class="mt-5" @click="load(id)">Try again</BaseButton>
    </BaseCard>

    <BaseCard v-else-if="!listing || !isOwner" padding="lg" class="mt-8">
      <h1 class="text-2xl font-bold text-body">
        {{ listing ? 'You can only edit your own cargo listings.' : 'This listing is not available.' }}
      </h1>
      <p class="mt-2 text-sm text-muted">
        {{ listing ? 'Ask the owner to make changes instead.' : 'It may have been cancelled or removed.' }}
      </p>
      <RouterLink
        to="/cargos"
        class="mt-5 inline-flex min-h-11 items-center rounded-xl bg-brand px-5 text-sm font-semibold text-ink"
      >
        Browse cargo
      </RouterLink>
    </BaseCard>

    <template v-else-if="ready">
      <div class="mt-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p class="text-xs font-semibold uppercase tracking-[0.16em] text-brand-strong dark:text-brand">
            Edit listing
          </p>
          <h1 tabindex="-1" class="text-3xl font-bold tracking-[-0.03em] text-body sm:text-4xl">
            Edit cargo
          </h1>
          <p class="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            Update the load details or route, or cancel the listing altogether.
          </p>
        </div>
        <BaseButton variant="danger" :loading="cargoStore.loading" @click="cancel">
          Cancel listing
        </BaseButton>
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
              hint="Leave blank to clear"
              optional
            >
              <BaseInput
                id="cargo-volume"
                v-model="form.volume"
                type="text"
                inputmode="decimal"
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
                :invalid="invalid"
                :aria-describedby="describedBy(hintId, errorId)"
                @blur="touched.type = true"
              />
            </FormField>

            <FormField
              v-slot="{ hintId, errorId, invalid }"
              label="Arrival date"
              field-id="cargo-arrival-date"
              :error="showError('arrivalDate')"
              hint="Past dates are allowed on existing listings."
              required
            >
              <BaseInput
                id="cargo-arrival-date"
                v-model="form.arrivalDate"
                type="date"
                :invalid="invalid"
                :aria-describedby="describedBy(hintId, errorId)"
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
                :invalid="Boolean(showError('presentPortId'))"
                :aria-describedby="
                  showError('presentPortId') ? 'cargo-origin-port-error' : undefined
                "
                @update:model-value="(value) => (form.presentPortId = value)"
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
                :invalid="Boolean(showError('destinationPortId'))"
                :aria-describedby="
                  showError('destinationPortId') ? 'cargo-destination-port-error' : undefined
                "
                @update:model-value="(value) => (form.destinationPortId = value)"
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
            hint="Up to 2000 characters."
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
            <BaseButton type="button" variant="ghost" :disabled="cargoStore.loading" @click="reset">
              Reset changes
            </BaseButton>
            <BaseButton type="submit" :loading="cargoStore.loading">
              {{ cargoStore.loading ? 'Saving…' : 'Save changes' }}
            </BaseButton>
          </div>
        </form>
      </BaseCard>
    </template>
  </section>
</template>
