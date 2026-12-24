import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkMyIp, IpCheckError, traceMyRoute } from '../ipCheck'

afterEach(() => vi.unstubAllGlobals())

describe('checkMyIp', () => {
  // The check is never tied to an account: no credentials, no auth header, no referrer, nothing cached.
  it('asks without credentials, authorization, referrer or cache', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ code: 0, data: { ip: '81.0.113.4' } }) })
    vi.stubGlobal('fetch', fetch)
    expect((await checkMyIp()).ip).toBe('81.0.113.4')
    const [url, init] = fetch.mock.calls[0]!
    expect(String(url)).toMatch(/\/api\/v1\/ip-check$/)
    expect(init).toMatchObject({ method: 'GET', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' })
    expect(Object.keys(init.headers)).toEqual(['Accept'])
    await traceMyRoute()
    expect(String(fetch.mock.calls[1]![0])).toMatch(/\/api\/v1\/ip-check\/route$/)
    expect(fetch.mock.calls[1]![1]).toEqual(init)
  })

  it('reports the status of a refusal', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 429, json: async () => ({}) }))
    await expect(checkMyIp()).rejects.toEqual(new IpCheckError(429))
  })
})
