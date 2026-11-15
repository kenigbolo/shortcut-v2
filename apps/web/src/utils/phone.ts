/**
 * Phone numbers are stored as free-form strings by the API. We only group the
 * digits for display and compare numbers by their digit signature, so a
 * formatting change never looks like an edit to the user.
 */

/** Dialling codes of the countries offered by the country picker. */
const KNOWN_CALLING_CODES = [
  '351', '358', '353', '357', '359', '352', '356', '370', '371', '372',
  '385', '386', '420', '421', '212', '30', '31', '32', '33', '34',
  '36', '39', '40', '43', '44', '45', '46', '47', '48', '49', '90',
].sort((a, b) => b.length - a.length)

/** Shared copy so the hint, the error and the validator cannot drift apart. */
export const PHONE_EXAMPLE = '+351 912 345 678'
export const PHONE_HINT = `6–15 digits, e.g. ${PHONE_EXAMPLE}.`
export const PHONE_ERROR = `Enter a phone number with 6–15 digits, e.g. ${PHONE_EXAMPLE}.`

/**
 * Keep a leading `+` and the digits. This is the value we compare and the
 * value we consider canonical — brackets, spaces and dashes are decoration.
 */
export function normalizePhone(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return ''
  const digits = trimmed.replace(/\D/g, '')
  if (!digits) return ''
  return trimmed.startsWith('+') ? `+${digits}` : digits
}

function groupDigits(digits: string): string {
  const groups: string[] = []
  for (let index = 0; index < digits.length; index += 3) {
    groups.push(digits.slice(index, index + 3))
  }
  return groups.join(' ')
}

/** UK numbers read best as 4-3-3 (or 4-3-4 for eleven national digits). */
function groupNational(callingCode: string, national: string): string {
  if (callingCode === '44' && national.length >= 10) {
    return `${national.slice(0, 4)} ${national.slice(4, 7)} ${national.slice(7)}`
  }
  return groupDigits(national)
}

/**
 * Group a number for display without touching the stored representation:
 * `+351912345678` → `+351 912 345 678`.
 */
export function formatPhone(value: string): string {
  const normalized = normalizePhone(value)
  if (!normalized) return ''

  if (!normalized.startsWith('+')) return groupDigits(normalized)

  const digits = normalized.slice(1)
  const callingCode = KNOWN_CALLING_CODES.find(
    (code) => digits.startsWith(code) && digits.length > code.length,
  )

  if (!callingCode) return `+${groupDigits(digits)}`

  const national = digits.slice(callingCode.length)
  return `+${callingCode} ${groupNational(callingCode, national)}`
}

/**
 * Deliberately permissive: international numbers come in many shapes. We only
 * insist on plausible punctuation and 6–15 digits, which still catches typos
 * without rejecting valid formats.
 */
export function isValidPhone(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return true
  if (!/^[+()\d\s.-]+$/.test(trimmed)) return false
  const digits = trimmed.replace(/\D/g, '')
  return digits.length >= 6 && digits.length <= 15
}
