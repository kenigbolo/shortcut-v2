/**
 * Helpers for the `?redirect=` query parameter.
 *
 * Only same-origin, path-only destinations are allowed: an attacker must not
 * be able to turn the sign-in screen into an open redirect towards a
 * phishing site.
 */

const DEFAULT_FALLBACK = '/profile'

/** Characters that are never valid in a redirect target. */
const UNSAFE_CHARACTERS = /[\u0000-\u001F\u007F\\]/

function currentOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin
  }
  return 'http://localhost'
}

/**
 * Return `value` when it is a safe internal path, otherwise the fallback.
 *
 * Rejected: absolute URLs, protocol-relative URLs (`//evil.com`), backslash
 * variants (`/\evil.com`) and anything carrying control characters.
 */
export function safeInternalRedirect(
  value: unknown,
  fallback: string = DEFAULT_FALLBACK,
): string {
  if (typeof value !== 'string') return fallback

  const candidate = value.trim()
  if (!candidate.startsWith('/')) return fallback
  if (UNSAFE_CHARACTERS.test(candidate)) return fallback

  const origin = currentOrigin()
  let url: URL
  try {
    url = new URL(candidate, origin)
  } catch {
    return fallback
  }

  if (url.origin !== origin) return fallback

  return `${url.pathname}${url.search}${url.hash}`
}

/**
 * Same as {@link safeInternalRedirect} but returns `undefined` instead of a
 * fallback, for links that should simply drop the parameter.
 */
export function safeInternalRedirectOrUndefined(value: unknown): string | undefined {
  const redirect = safeInternalRedirect(value, '')
  return redirect ? redirect : undefined
}
