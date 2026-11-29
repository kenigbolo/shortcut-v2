import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import { api, cargosApi, setUnauthorizedHandler, shipsApi } from '@/api/client'
import type { CargoFilters, ShipFilters } from '@/types/api'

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

  it('passes cargo and ship filters as raw axios params', async () => {
    const configs: InternalAxiosRequestConfig[] = []
    api.defaults.adapter = async (config) => {
      configs.push(config)
      return ok(config, { data: [], total: 0, page: 1, limit: 20 })
    }

    const cargoFilters: CargoFilters = {
      presentPort: 'port-1',
      type: 'BULK',
      minWeight: '100',
      maxWeight: undefined,
      status: 'CLOSED',
      owner: 'me',
      page: 2,
      limit: 10,
    }
    const shipFilters: ShipFilters = {
      minSpace: '500',
      maxSpace: undefined,
      type: 'TANKER',
      owner: 'me',
    }

    await cargosApi.list(cargoFilters)
    await shipsApi.list(shipFilters)

    expect(configs.map((config) => config.url)).toEqual(['/cargos', '/ships'])
    expect(configs[0]?.method).toBe('get')
    expect(configs[0]?.params).toEqual(cargoFilters)
    expect(configs[1]?.params).toEqual(shipFilters)
    // `undefined` stays undefined (axios omits it) and no boolean was introduced.
    expect(JSON.stringify(configs[0]?.params)).not.toContain('undefined')
    expect(JSON.stringify(configs[0]?.params)).not.toContain('false')
    expect(JSON.stringify(configs[1]?.params)).toContain('"owner":"me"')
  })

  it('routes listing detail and mutations to the right endpoints', async () => {
    api.defaults.adapter = async (config) => {
      calls.push(`${config.method?.toUpperCase()} ${config.url}`)
      return ok(config, { id: 'listing-1' })
    }

    await cargosApi.get('cargo/1')
    await cargosApi.create({
      weight: '10',
      type: 'BULK',
      presentPortId: 'p1',
      destinationPortId: 'p2',
      arrivalDate: '2026-12-01',
    })
    await cargosApi.update('cargo-1', { status: 'CLOSED' })
    await cargosApi.cancel('cargo-1')
    await shipsApi.get('ship/1')
    await shipsApi.create({
      grossTonne: '1',
      deadWeight: '2',
      type: 'OTHER',
      presentPortId: 'p1',
      departureDate: '2026-12-01',
      availableSpace: '1',
    })
    await shipsApi.update('ship-1', { status: 'CLOSED' })
    await shipsApi.cancel('ship-1')

    expect(calls).toEqual([
      'GET /cargos/cargo%2F1',
      'POST /cargos',
      'PATCH /cargos/cargo-1',
      'DELETE /cargos/cargo-1',
      'GET /ships/ship%2F1',
      'POST /ships',
      'PATCH /ships/ship-1',
      'DELETE /ships/ship-1',
    ])
  })
})
