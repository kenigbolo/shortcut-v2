import { isAxiosError } from 'axios'

interface ApiErrorBody {
  message?: string | string[]
  error?: string
}

const GENERIC_MESSAGES = new Set(['Unauthorized', 'Forbidden', 'Not Found', 'Bad Request'])

/**
 * True when the API definitively rejected the request with a 401. Only this
 * case proves that no valid session exists — a network error or a 5xx leaves
 * the session state unknown.
 */
export function isUnauthorized(error: unknown): boolean {
  return isAxiosError(error) && error.response?.status === 401
}

/** True when the user or resource simply does not exist (or is private). */
export function isNotFound(error: unknown): boolean {
  return isAxiosError(error) && error.response?.status === 404
}

export function toErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  if (isAxiosError<ApiErrorBody>(error)) {
    const bodyMessage = error.response?.data?.message
    if (Array.isArray(bodyMessage)) {
      const joined = bodyMessage.filter(Boolean).join(' ')
      if (joined) return joined
    }
    if (typeof bodyMessage === 'string' && bodyMessage.trim() && !GENERIC_MESSAGES.has(bodyMessage)) {
      return bodyMessage
    }
    if (!error.response) {
      return 'We could not reach the server. Check your connection and try again.'
    }
  }

  if (error instanceof Error && error.message && !GENERIC_MESSAGES.has(error.message)) {
    return error.message
  }

  return fallback
}
