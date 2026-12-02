import { describe, it, expect, vi } from 'vitest'
import { createClient, ApiError, RateLimitError } from '../../src/api/http'

function res(status: number, body?: unknown, headers: Record<string, string> = {}) {
  return new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status, headers })
}
function rateLimited(retryAfter?: string) {
  const r = new Response('Rate limit exceeded.', {
    status: 429,
    headers: retryAfter ? { 'Retry-After': retryAfter } : {},
  })
  r.json = () => {
    throw new Error('json() must not be called on 429')
  }
  return r
}
const mk = (fetchImpl: any, sleep = vi.fn(async () => {})) =>
  ({ client: createClient({ appKey: 'test-key', fetchImpl, sleep }), sleep })

describe('http client', () => {
  it('sends app key and Accept-Language', async () => {
    const f = vi.fn(async () => res(200, { a: 1 }))
    const { client } = mk(f)
    expect(await client.get('/x', { lang: 'es' })).toEqual({ a: 1 })
    const [url, init] = f.mock.calls[0] as any
    expect(url).toBe('https://api.youversion.com/v1/x')
    const h = new Headers(init.headers)
    expect(h.get('X-YVP-App-Key')).toBe('test-key')
    expect(h.get('Accept-Language')).toBe('es')
  })

  it('dedupes concurrent identical calls and caches resolved', async () => {
    const f = vi.fn(async () => res(200, { a: 1 }))
    const { client } = mk(f)
    const [a, b] = await Promise.all([client.get('/x'), client.get('/x')])
    expect(a).toEqual(b)
    await client.get('/x')
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('resolves null on 204', async () => {
    const { client } = mk(vi.fn(async () => res(204)))
    expect(await client.get('/x')).toBeNull()
  })

  it('429 then 200: sleeps Retry-After once and resolves', async () => {
    const f = vi.fn().mockResolvedValueOnce(rateLimited('2')).mockResolvedValueOnce(res(200, { ok: true }))
    const { client, sleep } = mk(f)
    expect(await client.get('/x')).toEqual({ ok: true })
    expect(sleep).toHaveBeenCalledTimes(1)
    expect(sleep).toHaveBeenCalledWith(2000)
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('429 without Retry-After uses 1s default', async () => {
    const f = vi.fn().mockResolvedValueOnce(rateLimited()).mockResolvedValueOnce(res(200, {}))
    const { client, sleep } = mk(f)
    await client.get('/x')
    expect(sleep).toHaveBeenCalledWith(1000)
  })

  it('429 twice rejects RateLimitError without reading body json', async () => {
    const f = vi.fn().mockResolvedValueOnce(rateLimited('1')).mockResolvedValueOnce(rateLimited('1'))
    const { client } = mk(f)
    const p = client.get('/x')
    await expect(p).rejects.toBeInstanceOf(RateLimitError)
    await expect(p).rejects.toMatchObject({ status: 429 })
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('404 rejects ApiError and is evicted so a later call refetches', async () => {
    const f = vi.fn().mockResolvedValueOnce(res(404, { fault: 'nope' })).mockResolvedValueOnce(res(200, { ok: 1 }))
    const { client } = mk(f)
    const err: any = await client.get('/x').catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(404)
    expect(await client.get('/x')).toEqual({ ok: 1 })
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('encodes arrays as repeated name[]=v without doubling []', async () => {
    const f = vi.fn(async () => res(200, {}))
    const { client } = mk(f)
    await client.get('/x', { query: { fields: ['verses', 'videos'], 'tags[]': ['a'], q: 'b c' } })
    const url = (f.mock.calls[0] as any)[0] as string
    expect(url).toContain('fields[]=verses&fields[]=videos')
    expect(url).toContain('tags[]=a')
    expect(url).not.toContain('[][]')
    expect(url).toContain('q=b%20c')
  })

  it('cache key ignores query key order', async () => {
    const f = vi.fn(async () => res(200, {}))
    const { client } = mk(f)
    await client.get('/x', { query: { a: '1', b: '2' } })
    await client.get('/x', { query: { b: '2', a: '1' } })
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('fetch rejects twice (CORS-less 429): sleeps 1s once, then RateLimitError with cause', async () => {
    const boom = new TypeError('Failed to fetch')
    const f = vi.fn().mockRejectedValueOnce(boom).mockRejectedValueOnce(boom)
    const { client, sleep } = mk(f)
    const err: any = await client.get('/x').catch((e) => e)
    expect(err).toBeInstanceOf(RateLimitError)
    expect(err.cause).toBe(boom)
    expect(sleep).toHaveBeenCalledTimes(1)
    expect(sleep).toHaveBeenCalledWith(1000)
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('fetch rejects once then 200: resolves data', async () => {
    const f = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(res(200, { ok: 1 }))
    const { client, sleep } = mk(f)
    expect(await client.get('/x')).toEqual({ ok: 1 })
    expect(sleep).toHaveBeenCalledWith(1000)
  })

  it('AbortError is rethrown without retry', async () => {
    const abort = new DOMException('aborted', 'AbortError')
    const f = vi.fn().mockRejectedValueOnce(abort)
    const { client, sleep } = mk(f)
    await expect(client.get('/x')).rejects.toBe(abort)
    expect(sleep).not.toHaveBeenCalled()
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('caps Retry-After at 10s', async () => {
    const f = vi.fn().mockResolvedValueOnce(rateLimited('3600')).mockResolvedValueOnce(res(200, {}))
    const { client, sleep } = mk(f)
    await client.get('/x')
    expect(sleep).toHaveBeenCalledWith(10000)
  })
})
