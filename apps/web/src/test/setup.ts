import { vi } from 'vitest'

// jsdom does not implement scrolling: the router calls `window.scrollTo` on
// every navigation, which would spam the test output.
if (typeof window !== 'undefined') {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
}
