import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import { api, setUnauthorizedHandler } from '@/api/client'

function ok(config: InternalAxiosRequestConfig, data: unknown = {}): AxiosResponse {
  return {
    data,
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  }
}

function fail(config: InternalAxiosRequestConfig, status: number): AxiosError {
  return new AxiosError(
    `Request failed with status code ${status}`,
    AxiosError.ERR_BAD_REQUEST,
    config,
    {},
    {
      data: {},
      status,
      statusText: '',
      headers: {},
      config,
    },
  )
}

describe('api client', () => {
  let calls: string[]

  beforeEach(() => {
    calls = []
    setUnauthorizedHandler(null)
  })

  afterEach(() => {
    setUnauthorizedHandler(null)
    api.defaults.adapter = undefined
  })

  it('refreshes once when two requests fail with 401 at the same time', async () => {
    let attempts = 0
    api.defaults.adapter = async (config) => {
      calls.push(config.url ?? '')
      if (config.url === '/auth/refresh') return ok(config, { ok: true })
      if (config.url === '/users/me') {
        attempts += 1
        if (attempts <= 2) throw fail(config, 401)
        return ok(config, { id: 'user-1' })
      }
      throw fail(config, 404)
    }
    const unauthorized = vi.fn()
    setUnauthorizedHandler(unauthorized)

    const [first, second] = await Promise.all([api.get('/users/me'), api.get('/users/me')])

    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(calls.filter((url) => url === '/auth/refresh')).toHaveLength(1)
    // Two original requests plus one retry each.
    expect(attempts).toBe(4)
    expect(unauthorized).not.toHaveBeenCalled()
  })

  it('does not loop when the retried request is rejected again', async () => {
    let attempts = 0
    api.defaults.adapter = async (config) => {
      calls.push(config.url ?? '')
      if (config.url === '/auth/refresh') return ok(config, { ok: true })
      if (config.url === '/users/me') {
        attempts += 1
        throw fail(config, 401)
      }
      throw fail(config, 404)
    }
    const unauthorized = vi.fn()
    setUnauthorizedHandler(unauthorized)

    await expect(api.get('/users/me')).rejects.toBeInstanceOf(AxiosError)

    expect(attempts).toBe(2)
    expect(calls.filter((url) => url === '/auth/refresh')).toHaveLength(1)
    expect(unauthorized).toHaveBeenCalledTimes(1)
  })

  it('never refreshes or signs out for auth endpoints', async () => {
    api.defaults.adapter = async (config) => {
      calls.push(config.url ?? '')
      throw fail(config, 401)
    }
    const unauthorized = vi.fn()
    setUnauthorizedHandler(unauthorized)

    await expect(api.post('/auth/login', { email: 'a@b.c' })).rejects.toBeInstanceOf(AxiosError)
    await expect(api.post('/auth/register', {})).rejects.toBeInstanceOf(AxiosError)

    expect(calls).toEqual(['/auth/login', '/auth/register'])
    expect(unauthorized).not.toHaveBeenCalled()
  })

  it('reports the expired session when the refresh itself fails', async () => {
    api.defaults.adapter = async (config) => {
      calls.push(config.url ?? '')
      if (config.url === '/auth/refresh') throw fail(config, 401)
      throw fail(config, 401)
    }
    const unauthorized = vi.fn()
    setUnauthorizedHandler(unauthorized)

    await expect(api.get('/users/me')).rejects.toBeInstanceOf(AxiosError)

    expect(calls).toContain('/auth/refresh')
    expect(unauthorized).toHaveBeenCalledTimes(1)
  })

  it('keeps the session when the refresh endpoint is unreachable', async () => {
    api.defaults.adapter = async (config) => {
      calls.push(config.url ?? '')
      if (config.url === '/auth/refresh') {
        throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config)
      }
      throw fail(config, 401)
    }
    const unauthorized = vi.fn()
    setUnauthorizedHandler(unauthorized)

    await expect(api.get('/users/me')).rejects.toBeInstanceOf(AxiosError)

    expect(calls).toEqual(['/users/me', '/auth/refresh'])
    // A flaky connection is not proof that the cookie session is gone.
    expect(unauthorized).not.toHaveBeenCalled()
  })

  it('keeps the session when the refresh endpoint returns a 5xx', async () => {
    api.defaults.adapter = async (config) => {
      calls.push(config.url ?? '')
      if (config.url === '/auth/refresh') throw fail(config, 503)
      throw fail(config, 401)
    }
    const unauthorized = vi.fn()
    setUnauthorizedHandler(unauthorized)

    await expect(api.get('/users/me')).rejects.toBeInstanceOf(AxiosError)

    expect(unauthorized).not.toHaveBeenCalled()
  })

  it('treats a 403 from the refresh endpoint as a dead session', async () => {
    api.defaults.adapter = async (config) => {
      calls.push(config.url ?? '')
      if (config.url === '/auth/refresh') throw fail(config, 403)
      throw fail(config, 401)
    }
    const unauthorized = vi.fn()
    setUnauthorizedHandler(unauthorized)

    await expect(api.get('/users/me')).rejects.toBeInstanceOf(AxiosError)

    expect(unauthorized).toHaveBeenCalledTimes(1)
  })

  it('leaves non-401 failures alone', async () => {
    api.defaults.adapter = async (config) => {
      calls.push(config.url ?? '')
      throw fail(config, 500)
    }
    const unauthorized = vi.fn()
    setUnauthorizedHandler(unauthorized)

    await expect(api.get('/users/me')).rejects.toBeInstanceOf(AxiosError)

    expect(calls).toEqual(['/users/me'])
    expect(unauthorized).not.toHaveBeenCalled()
  })
})
