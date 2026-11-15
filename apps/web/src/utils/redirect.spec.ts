import { describe, expect, it } from 'vitest'
import { safeInternalRedirect, safeInternalRedirectOrUndefined } from '@/utils/redirect'

describe('safeInternalRedirect', () => {
  it('keeps internal paths', () => {
    expect(safeInternalRedirect('/profile')).toBe('/profile')
    expect(safeInternalRedirect('/ports?search=lisbon#top')).toBe('/ports?search=lisbon#top')
  })

  it('rejects absolute urls', () => {
    expect(safeInternalRedirect('https://evil.com')).toBe('/profile')
    expect(safeInternalRedirect('http://evil.com/profile')).toBe('/profile')
    expect(safeInternalRedirect('javascript:alert(1)')).toBe('/profile')
  })

  it('rejects protocol relative urls', () => {
    expect(safeInternalRedirect('//evil.com')).toBe('/profile')
    expect(safeInternalRedirect('//evil.com/profile')).toBe('/profile')
  })

  it('rejects backslash variants', () => {
    expect(safeInternalRedirect('/\\evil.com')).toBe('/profile')
    expect(safeInternalRedirect('/\\evil.com/profile')).toBe('/profile')
    expect(safeInternalRedirect('\\\\evil.com')).toBe('/profile')
  })

  it('rejects control characters', () => {
    expect(safeInternalRedirect('/profile\nSet-Cookie: a=b')).toBe('/profile')
    expect(safeInternalRedirect('/profile\r\nLocation: https://evil.com')).toBe('/profile')
    expect(safeInternalRedirect('/\u0000/evil.com')).toBe('/profile')
    expect(safeInternalRedirect('/profile\u007F')).toBe('/profile')
  })

  it('rejects values that are not a single string', () => {
    expect(safeInternalRedirect(null)).toBe('/profile')
    expect(safeInternalRedirect(undefined)).toBe('/profile')
    expect(safeInternalRedirect(['/profile', '/ports'])).toBe('/profile')
    expect(safeInternalRedirect(42)).toBe('/profile')
  })

  it('uses the given fallback', () => {
    expect(safeInternalRedirect('https://evil.com', '/')).toBe('/')
    expect(safeInternalRedirectOrUndefined('https://evil.com')).toBeUndefined()
    expect(safeInternalRedirectOrUndefined('/ports')).toBe('/ports')
  })
})
