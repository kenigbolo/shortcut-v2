import type {
  Cargo,
  CargoType,
  CreateCargoPayload,
  UpdateCargoPayload,
} from '@/types/api'

export interface CargoFormState {
  weight: string
  volume: string
  density: string
  type: CargoType | ''
  presentPortId: string
  destinationPortId: string
  arrivalDate: string
  description: string
}

export type CargoFormField = keyof CargoFormState
export type CargoFormErrors = Partial<Record<CargoFormField, string>>

export function emptyCargoForm(): CargoFormState {
  return {
    weight: '',
    volume: '',
    density: '',
    type: '',
    presentPortId: '',
    destinationPortId: '',
    arrivalDate: '',
    description: '',
  }
}

export function cargoFormFromCargo(cargo: Cargo): CargoFormState {
  return {
    weight: cargo.weight,
    volume: cargo.volume ?? '',
    density: cargo.density ?? '',
    type: cargo.type,
    presentPortId: cargo.presentPort.id,
    destinationPortId: cargo.destinationPort.id,
    // A datetime from the API is shown in the date input as YYYY-MM-DD.
    arrivalDate: cargo.arrivalDate.slice(0, 10),
    description: cargo.description ?? '',
  }
}

function isDecimal(value: string, minimum: number): boolean {
  if (!/^\d+(\.\d+)?$/.test(value)) return false
  const numeric = Number(value)
  return Number.isFinite(numeric) && numeric >= minimum
}

function parseDate(value: string): number | null {
  const time = Date.parse(`${value}T00:00:00Z`)
  return Number.isFinite(time) ? time : null
}

/** Mirrors the create/update DTOs; PATCH deliberately skips the future-date rule. */
export function validateCargoForm(
  form: CargoFormState,
  mode: 'create' | 'edit',
): CargoFormErrors {
  const errors: CargoFormErrors = {}

  if (!form.weight.trim()) errors.weight = 'Weight is required.'
  else if (!isDecimal(form.weight.trim(), 0.001)) {
    errors.weight = 'Weight must be greater than 0.'
  }

  if (form.volume.trim() && !isDecimal(form.volume.trim(), 0)) {
    errors.volume = 'Volume must be zero or greater.'
  }
  if (form.density.trim() && !isDecimal(form.density.trim(), 0)) {
    errors.density = 'Density must be zero or greater.'
  }
  if (!form.type) errors.type = 'Cargo type is required.'
  if (!form.presentPortId) errors.presentPortId = 'Origin port is required.'
  if (!form.destinationPortId) errors.destinationPortId = 'Destination port is required.'

  const arrivalTime = form.arrivalDate ? parseDate(form.arrivalDate) : null
  if (!form.arrivalDate) errors.arrivalDate = 'Arrival date is required.'
  else if (mode === 'create' && (arrivalTime === null || arrivalTime <= Date.now())) {
    errors.arrivalDate = 'Arrival date must be in the future.'
  } else if (
    mode === 'edit' &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(form.arrivalDate) || arrivalTime === null)
  ) {
    errors.arrivalDate = 'Arrival date is invalid.'
  }

  if (form.description.length > 2000) {
    errors.description = 'Description must be 2000 characters or fewer.'
  }

  return errors
}

function toIsoDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toISOString()
}

export function toCreatePayload(form: CargoFormState): CreateCargoPayload {
  const payload: CreateCargoPayload = {
    weight: form.weight.trim(),
    type: form.type as CargoType,
    presentPortId: form.presentPortId,
    destinationPortId: form.destinationPortId,
    arrivalDate: toIsoDate(form.arrivalDate),
  }
  if (form.volume.trim()) payload.volume = form.volume.trim()
  if (form.density.trim()) payload.density = form.density.trim()
  if (form.description.trim()) payload.description = form.description.trim()
  return payload
}

/** Blank optional fields are sent as null so owners can clear stored values. */
export function toUpdatePayload(form: CargoFormState): UpdateCargoPayload {
  return {
    weight: form.weight.trim(),
    volume: form.volume.trim() || null,
    density: form.density.trim() || null,
    type: form.type as CargoType,
    presentPortId: form.presentPortId,
    destinationPortId: form.destinationPortId,
    arrivalDate: toIsoDate(form.arrivalDate),
    description: form.description.trim() || null,
  }
}
