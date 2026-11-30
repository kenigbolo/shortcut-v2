import { describe, expect, it } from 'vitest'
import type { Ship } from '@/types/api'
import {
  emptyShipForm,
  shipFormFromShip,
  toCreatePayload,
  toUpdatePayload,
  validateShipForm,
  type ShipFormState,
} from '@/utils/shipForm'

const futureDate = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)

function validForm(overrides: Partial<ShipFormState> = {}): ShipFormState {
  return {
    ...emptyShipForm(),
    grossTonne: '25000.000',
    deadWeight: '40000.000',
    availableSpace: '30000.000',
    type: 'BULK_CARRIER',
    presentPortId: 'port-1',
    departureDate: futureDate,
    ...overrides,
  }
}

const ship: Ship = {
  id: 'ship-1',
  ownerId: 'user-1',
  grossTonne: '25000.000',
  deadWeight: '40000.000',
  imo: 'IMO 1234567',
  type: 'TANKER',
  presentPort: { id: 'port-1', name: 'Lisbon', country: 'PT' },
  destinationPort: { id: 'port-2', name: 'Rotterdam', country: 'NL' },
  departureDate: '2020-12-10T00:00:00.000Z',
  availableSpace: '30000.000',
  price: '9500.50',
  status: 'OPEN',
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-21T10:00:00.000Z',
  owner: { id: 'user-1', username: 'ada' },
  auction: null,
}

describe('ship form utility', () => {
  it('names every required field on an empty form', () => {
    expect(validateShipForm(emptyShipForm(), 'create')).toMatchObject({
      grossTonne: 'Gross tonne is required.',
      deadWeight: 'Dead weight is required.',
      availableSpace: 'Available space is required.',
      type: 'Ship type is required.',
      presentPortId: 'Current port is required.',
      departureDate: 'Departure date is required.',
    })
  })

  it('requires a future departure date only when creating', () => {
    const past = validForm({ departureDate: '2020-01-01' })
    expect(validateShipForm(past, 'create').departureDate).toBe(
      'Departure date must be in the future.',
    )
    expect(validateShipForm(past, 'edit').departureDate).toBeUndefined()
    expect(validateShipForm(validForm({ departureDate: 'not-a-date' }), 'edit').departureDate).toBe(
      'Departure date is invalid.',
    )
  })

  it('rejects non-decimal measures and negative prices', () => {
    const errors = validateShipForm(
      validForm({ grossTonne: 'abc', deadWeight: '0', availableSpace: '-1', price: '-5' }),
      'create',
    )
    expect(errors.grossTonne).toBe('Gross tonne must be greater than 0.')
    expect(errors.deadWeight).toBe('Dead weight must be greater than 0.')
    expect(errors.availableSpace).toBe('Available space must be greater than 0.')
    expect(errors.price).toBe('Price must be zero or greater.')
  })

  it('enforces availableSpace <= deadWeight using the form values together', () => {
    expect(validateShipForm(validForm({ availableSpace: '40001' }), 'create').availableSpace).toBe(
      'Available space cannot be greater than dead weight.',
    )
    // Lowering DWT below the stored space must fail just like raising space.
    expect(validateShipForm(validForm({ deadWeight: '20000' }), 'edit').availableSpace).toBe(
      'Available space cannot be greater than dead weight.',
    )
    expect(validateShipForm(validForm({ availableSpace: '40000.000' }), 'edit')).toEqual({})
  })

  it('omits blank optional fields on create and sends nulls on update', () => {
    expect(toCreatePayload(validForm())).toEqual({
      grossTonne: '25000.000',
      deadWeight: '40000.000',
      availableSpace: '30000.000',
      type: 'BULK_CARRIER',
      presentPortId: 'port-1',
      departureDate: `${futureDate}T00:00:00.000Z`,
    })
    expect(
      toCreatePayload(validForm({ imo: ' IMO 1234567 ', destinationPortId: 'port-2', price: '9500' })),
    ).toMatchObject({ imo: 'IMO 1234567', destinationPortId: 'port-2', price: '9500' })

    expect(toUpdatePayload(validForm())).toMatchObject({
      imo: null,
      destinationPortId: null,
      price: null,
    })
  })

  it('hydrates from a detail response including optional fields', () => {
    expect(shipFormFromShip(ship)).toEqual({
      grossTonne: '25000.000',
      deadWeight: '40000.000',
      imo: 'IMO 1234567',
      type: 'TANKER',
      presentPortId: 'port-1',
      destinationPortId: 'port-2',
      departureDate: '2020-12-10',
      availableSpace: '30000.000',
      price: '9500.50',
    })
    expect(shipFormFromShip({ ...ship, imo: null, destinationPort: null, price: null })).toMatchObject({
      imo: '',
      destinationPortId: '',
      price: '',
    })
  })
})
