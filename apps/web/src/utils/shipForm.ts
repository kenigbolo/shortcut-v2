import type {
  CreateShipPayload,
  Ship,
  ShipType,
  UpdateShipPayload,
} from '@/types/api'

export interface ShipFormState {
  grossTonne: string
  deadWeight: string
  imo: string
  type: ShipType | ''
  presentPortId: string
  destinationPortId: string
  departureDate: string
  availableSpace: string
  price: string
}

export type ShipFormField = keyof ShipFormState
export type ShipFormErrors = Partial<Record<ShipFormField, string>>

export function emptyShipForm(): ShipFormState {
  return {
    grossTonne: '',
    deadWeight: '',
    imo: '',
    type: '',
    presentPortId: '',
    destinationPortId: '',
    departureDate: '',
    availableSpace: '',
    price: '',
  }
}

export function shipFormFromShip(ship: Ship): ShipFormState {
  return {
    grossTonne: ship.grossTonne,
    deadWeight: ship.deadWeight,
    imo: ship.imo ?? '',
    type: ship.type,
    presentPortId: ship.presentPort.id,
    destinationPortId: ship.destinationPort?.id ?? '',
    // A datetime from the API is shown in the date input as YYYY-MM-DD.
    departureDate: ship.departureDate.slice(0, 10),
    availableSpace: ship.availableSpace,
    price: ship.price ?? '',
  }
}

function isDecimal(value: string, minimum: number): boolean {
  const numeric = parseDecimal(value)
  return numeric !== null && numeric >= minimum
}

function parseDecimal(value: string): number | null {
  if (!/^\d+(\.\d+)?$/.test(value)) return null
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric : null
}

function parseDate(value: string): number | null {
  const time = Date.parse(`${value}T00:00:00Z`)
  return Number.isFinite(time) ? time : null
}

/** Mirrors the create/update DTOs; PATCH deliberately skips the future-date rule. */
export function validateShipForm(
  form: ShipFormState,
  mode: 'create' | 'edit',
): ShipFormErrors {
  const errors: ShipFormErrors = {}

  if (!form.grossTonne.trim()) errors.grossTonne = 'Gross tonne is required.'
  else if (!isDecimal(form.grossTonne.trim(), 0.001)) {
    errors.grossTonne = 'Gross tonne must be greater than 0.'
  }

  if (!form.deadWeight.trim()) errors.deadWeight = 'Dead weight is required.'
  else if (!isDecimal(form.deadWeight.trim(), 0.001)) {
    errors.deadWeight = 'Dead weight must be greater than 0.'
  }

  if (!form.availableSpace.trim()) errors.availableSpace = 'Available space is required.'
  else if (!isDecimal(form.availableSpace.trim(), 0.001)) {
    errors.availableSpace = 'Available space must be greater than 0.'
  }

  if (form.price.trim() && !isDecimal(form.price.trim(), 0)) {
    errors.price = 'Price must be zero or greater.'
  }

  // The API compares the effective post-update values, so check the form's
  // values together: raising space or lowering DWT can break the invariant.
  const space = parseDecimal(form.availableSpace.trim())
  const deadWeight = parseDecimal(form.deadWeight.trim())
  if (
    space !== null &&
    deadWeight !== null &&
    space > deadWeight &&
    !errors.availableSpace &&
    !errors.deadWeight
  ) {
    errors.availableSpace = 'Available space cannot be greater than dead weight.'
  }

  if (!form.type) errors.type = 'Ship type is required.'
  if (!form.presentPortId) errors.presentPortId = 'Current port is required.'

  const departureTime = form.departureDate ? parseDate(form.departureDate) : null
  if (!form.departureDate) errors.departureDate = 'Departure date is required.'
  else if (mode === 'create' && (departureTime === null || departureTime <= Date.now())) {
    errors.departureDate = 'Departure date must be in the future.'
  } else if (
    mode === 'edit' &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(form.departureDate) || departureTime === null)
  ) {
    errors.departureDate = 'Departure date is invalid.'
  }

  return errors
}

function toIsoDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toISOString()
}

export function toCreatePayload(form: ShipFormState): CreateShipPayload {
  const payload: CreateShipPayload = {
    grossTonne: form.grossTonne.trim(),
    deadWeight: form.deadWeight.trim(),
    type: form.type as ShipType,
    presentPortId: form.presentPortId,
    departureDate: toIsoDate(form.departureDate),
    availableSpace: form.availableSpace.trim(),
  }
  if (form.imo.trim()) payload.imo = form.imo.trim()
  if (form.destinationPortId) payload.destinationPortId = form.destinationPortId
  if (form.price.trim()) payload.price = form.price.trim()
  return payload
}

/** Blank optional fields are sent as null so owners can clear stored values. */
export function toUpdatePayload(form: ShipFormState): UpdateShipPayload {
  return {
    grossTonne: form.grossTonne.trim(),
    deadWeight: form.deadWeight.trim(),
    imo: form.imo.trim() || null,
    type: form.type as ShipType,
    presentPortId: form.presentPortId,
    destinationPortId: form.destinationPortId || null,
    departureDate: toIsoDate(form.departureDate),
    availableSpace: form.availableSpace.trim(),
    price: form.price.trim() || null,
  }
}
