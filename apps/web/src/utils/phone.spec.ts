import { describe, expect, it } from 'vitest'
import { formatPhone, isValidPhone, normalizePhone } from '@/utils/phone'

describe('phone helpers', () => {
  it('compares numbers by their digit signature', () => {
    expect(normalizePhone('+351 912 345 678')).toBe('+351912345678')
    expect(normalizePhone('(351) 912-345-678')).toBe('351912345678')
    expect(normalizePhone('')).toBe('')
  })

  it('groups a known country code for display', () => {
    expect(formatPhone('+351912345678')).toBe('+351 912 345 678')
    expect(formatPhone('+441234567890')).toBe('+44 123 456 789 0')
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
})
