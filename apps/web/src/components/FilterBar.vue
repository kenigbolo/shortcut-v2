<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import BaseButton from '@/components/BaseButton.vue'
import BaseInput from '@/components/BaseInput.vue'
import BaseSelect from '@/components/BaseSelect.vue'
import FormField from '@/components/FormField.vue'
import PortSelect from '@/components/PortSelect.vue'
import {
  CARGO_TYPES,
  LISTING_STATUSES,
  SHIP_TYPES,
  type CargoFilters,
  type CargoStatus,
  type CargoType,
  type Port,
  type ShipFilters,
  type ShipType,
} from '@/types/api'
import type { SelectOption } from '@/types/ui'

type PortOption = Pick<Port, 'id' | 'name' | 'country'>

/** One shape for the draft; only mode-appropriate keys are emitted. */
interface FilterState {
  presentPort?: string
  destinationPort?: string
  type?: string
  minWeight?: string
  maxWeight?: string
  minSpace?: string
  maxSpace?: string
  fromDate?: string
  toDate?: string
  status?: CargoStatus
  owner?: 'me'
}

const props = withDefaults(
  defineProps<{
    mode: 'cargo' | 'ship'
    filters?: CargoFilters | ShipFilters
    ports?: readonly PortOption[]
    loading?: boolean
    /** Explicit owner view (e.g. "my listings"), independent of the filters. */
    ownerMode?: boolean
  }>(),
  { loading: false, ownerMode: false },
)

const emit = defineEmits<{
  'update:filters': [filters: CargoFilters | ShipFilters]
  search: [filters: CargoFilters | ShipFilters]
}>()

/**
 * The browse API forces status=OPEN unless owner=me, so only an explicit
 * owner view may offer closed/cancelled statuses. Being signed in alone is
 * not enough.
 */
const canViewAllStatuses = computed(
  () => props.ownerMode || props.filters?.owner === 'me',
)

function sanitizedStatus(status?: CargoStatus): CargoStatus {
  if (!canViewAllStatuses.value) return 'OPEN'
  return status && LISTING_STATUSES.includes(status) ? status : 'OPEN'
}

function initialState(): FilterState {
  const supplied = props.filters ?? {}
  return {
    ...supplied,
    owner: canViewAllStatuses.value ? (supplied.owner ?? 'me') : supplied.owner,
    status: sanitizedStatus(supplied.status),
  }
}

const draft = reactive<FilterState>(initialState())

watch(
  [() => props.filters, () => props.ownerMode],
  () => Object.assign(draft, initialState()),
  { deep: true },
)

function asOptions(values: readonly string[]): SelectOption[] {
  return values.map((value) => ({
    value,
    label: value
      .toLowerCase()
      .split('_')
      .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
      .join(' '),
  }))
}

const typeOptions = computed(() =>
  asOptions(props.mode === 'cargo' ? CARGO_TYPES : SHIP_TYPES),
)

const statusOptions = computed<SelectOption[]>(() =>
  canViewAllStatuses.value
    ? asOptions(LISTING_STATUSES)
    : [{ value: 'OPEN', label: 'Open' }],
)

/** Only fields valid for the current mode are emitted; blanks become absent. */
function payload(): CargoFilters | ShipFilters {
  const common: FilterState = {
    presentPort: draft.presentPort || undefined,
    destinationPort: draft.destinationPort || undefined,
    fromDate: draft.fromDate || undefined,
    toDate: draft.toDate || undefined,
    owner: canViewAllStatuses.value ? (draft.owner ?? 'me') : undefined,
    status: sanitizedStatus(draft.status),
  }

  if (props.mode === 'cargo') {
    return {
      ...common,
      type: (draft.type || undefined) as CargoType | undefined,
      minWeight: draft.minWeight || undefined,
      maxWeight: draft.maxWeight || undefined,
    }
  }

  return {
    ...common,
    type: (draft.type || undefined) as ShipType | undefined,
    minSpace: draft.minSpace || undefined,
    maxSpace: draft.maxSpace || undefined,
  }
}

function setField<K extends keyof FilterState>(key: K, value: FilterState[K]): void {
  draft[key] = value
  emit('update:filters', payload())
}

function setType(value: string): void {
  setField('type', value)
}

function setStatus(value: string): void {
  setField('status', value as CargoStatus)
}

function search(): void {
  const filters = payload()
  emit('update:filters', filters)
  emit('search', filters)
}

function clear(): void {
  const keys: Array<keyof FilterState> = [
    'presentPort',
    'destinationPort',
    'type',
    'minWeight',
    'maxWeight',
    'minSpace',
    'maxSpace',
    'fromDate',
    'toDate',
  ]
  for (const key of keys) delete draft[key]
  draft.status = 'OPEN'
  search()
}
</script>

<template>
  <form
    role="search"
    :aria-label="`Filter ${mode} listings`"
    class="rounded-card border border-hairline bg-surface p-4 shadow-card sm:p-6"
    @submit.prevent="search"
  >
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <PortSelect
        :id="`${mode}-filter-present-port`"
        :label="mode === 'cargo' ? 'Origin port' : 'Current port'"
        :model-value="draft.presentPort ?? ''"
        :ports="ports"
        @update:model-value="setField('presentPort', $event)"
      />

      <PortSelect
        :id="`${mode}-filter-destination-port`"
        label="Destination port"
        :model-value="draft.destinationPort ?? ''"
        :ports="ports"
        @update:model-value="setField('destinationPort', $event)"
      />

      <FormField :label="mode === 'cargo' ? 'Cargo type' : 'Ship type'" :field-id="`${mode}-filter-type`">
        <BaseSelect
          :id="`${mode}-filter-type`"
          :model-value="draft.type ?? ''"
          :options="typeOptions"
          placeholder="All types"
          @update:model-value="setType"
        />
      </FormField>

      <FormField
        :label="mode === 'cargo' ? 'Min weight (t)' : 'Min space (t)'"
        :field-id="`${mode}-filter-min-${mode === 'cargo' ? 'weight' : 'space'}`"
      >
        <BaseInput
          :id="`${mode}-filter-min-${mode === 'cargo' ? 'weight' : 'space'}`"
          :model-value="mode === 'cargo' ? (draft.minWeight ?? '') : (draft.minSpace ?? '')"
          type="text"
          inputmode="decimal"
          placeholder="Any"
          @update:model-value="mode === 'cargo' ? setField('minWeight', $event) : setField('minSpace', $event)"
        />
      </FormField>

      <FormField
        :label="mode === 'cargo' ? 'Max weight (t)' : 'Max space (t)'"
        :field-id="`${mode}-filter-max-${mode === 'cargo' ? 'weight' : 'space'}`"
      >
        <BaseInput
          :id="`${mode}-filter-max-${mode === 'cargo' ? 'weight' : 'space'}`"
          :model-value="mode === 'cargo' ? (draft.maxWeight ?? '') : (draft.maxSpace ?? '')"
          type="text"
          inputmode="decimal"
          placeholder="Any"
          @update:model-value="mode === 'cargo' ? setField('maxWeight', $event) : setField('maxSpace', $event)"
        />
      </FormField>

      <FormField label="From date" :field-id="`${mode}-filter-from-date`">
        <BaseInput
          :id="`${mode}-filter-from-date`"
          :model-value="draft.fromDate ?? ''"
          type="date"
          @update:model-value="setField('fromDate', $event)"
        />
      </FormField>

      <FormField label="To date" :field-id="`${mode}-filter-to-date`">
        <BaseInput
          :id="`${mode}-filter-to-date`"
          :model-value="draft.toDate ?? ''"
          type="date"
          @update:model-value="setField('toDate', $event)"
        />
      </FormField>

      <FormField
        label="Status"
        :field-id="`${mode}-filter-status`"
        :hint="canViewAllStatuses ? undefined : 'Browse results are always open listings.'"
      >
        <BaseSelect
          :id="`${mode}-filter-status`"
          :model-value="draft.status ?? 'OPEN'"
          :options="statusOptions"
          :disabled="!canViewAllStatuses"
          @update:model-value="setStatus"
        />
      </FormField>
    </div>

    <div class="mt-5 flex flex-col-reverse gap-3 border-t border-hairline pt-5 sm:flex-row sm:items-center sm:justify-end">
      <BaseButton type="button" variant="ghost" @click="clear">Clear filters</BaseButton>
      <BaseButton type="submit" :loading="loading">Search</BaseButton>
    </div>
  </form>
</template>
