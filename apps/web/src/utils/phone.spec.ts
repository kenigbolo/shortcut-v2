import { describe, expect, it } from 'vitest'
import {
  PHONE_ERROR,
  PHONE_HINT,
  formatPhone,
  isValidPhone,
  normalizePhone,
} from '@/utils/phone'

describe('phone helpers', () => {
  it('compares numbers by their digit signature', () => {
    expect(normalizePhone('+351 912 345 678')).toBe('+351912345678')
    expect(normalizePhone('(351) 912-345-678')).toBe('351912345678')
    expect(normalizePhone('')).toBe('')
  })

  it('groups a known country code for display', () => {
    expect(formatPhone('+351912345678')).toBe('+351 912 345 678')
    expect(formatPhone('+441234567890')).toBe('+44 1234 567 890')
    expect(formatPhone('+447911123456')).toBe('+44 7911 123 456')
    expect(formatPhone('912345678')).toBe('912 345 678')
    expect(formatPhone('')).toBe('')
  })

  it('keeps validation permissive but catches typos', () => {
    expect(isValidPhone('')).toBe(true)
    expect(isValidPhone('+351 912 345 678')).toBe(true)
    expect(isValidPhone('(351) 912-345')).toBe(true)
    expect(isValidPhone('+351 91')).toBe(false)
    expect(isValidPhone('call me')).toBe(false)
  })

  it('keeps the hint and error aligned with the validator', () => {
    expect(PHONE_HINT).toContain('6–15 digits')
    expect(PHONE_ERROR).toContain('6–15 digits')
    expect(isValidPhone('+351 91')).toBe(false)
    expect(isValidPhone('+351 912 345 678')).toBe(true)
  })
})
