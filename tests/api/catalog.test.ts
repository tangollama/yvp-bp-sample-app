import { describe, it, expect, vi, beforeEach } from 'vitest'
import fixture from '../fixtures/videos.sample.json'
import { loadCatalog, __resetCatalogCache } from '../../src/api/catalog'
import { safeGet, safeSet } from '../../src/api/storage'
import { CATALOG_TTL_MS } from '../../src/api/config'
import type { Client } from '../../src/api/http'

const raws = (fixture as any).data as any[]

function memStore(): Storage {
  const m = new Map<string, string>()
  return {
    get length() { return m.size },
    clear: () => m.clear(),
    getItem: (k) => (m.has(k) ? m.get(k)! : null),
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  }
}
const throwingStore = (): Storage => {
  const boom = () => { throw new Error('denied') }
  return { get length() { return boom() }, clear: boom, getItem: boom, key: boom, removeItem: boom, setItem: boom } as any
}
function pagedClient(pages: (any | null)[]): Client & { get: ReturnType<typeof vi.fn> } {
  return {
    get: vi.fn(async (_path: string, opts?: any) => {
      const token = opts?.query?.page_token
      return pages[token ? Number(token) : 0] ?? null
    }),
  } as any
}
const twoPages = () => [
  { data: raws.slice(0, 3), next_page_token: '1' },
  { data: raws.slice(3, 6) },
]

beforeEach(() => __resetCatalogCache())

describe('loadCatalog', () => {
  it('pages until no next_page_token and normalizes', async () => {
    const client = pagedClient(twoPages())
    const out = await loadCatalog(client, 'en', memStore())
    expect(client.get).toHaveBeenCalledTimes(2)
    expect(client.get.mock.calls[0][1]).toMatchObject({ lang: 'en', query: { page_size: '99' } })
    expect(client.get.mock.calls[1][1].query.page_token).toBe('1')
    expect(out.length).toBeGreaterThanOrEqual(2)
    expect(out.every((v) => v.hls && v.key.startsWith('en:'))).toBe(true)
  })

  it('reads from storage within TTL with a fresh client', async () => {
    const store = memStore()
    const first = await loadCatalog(pagedClient(twoPages()), 'en', store)
    __resetCatalogCache()
    const c2 = pagedClient(twoPages())
    const second = await loadCatalog(c2, 'en', store)
    expect(c2.get).not.toHaveBeenCalled()
    expect(second).toEqual(first)
  })

  it('refetches an expired entry', async () => {
    const store = memStore()
    await loadCatalog(pagedClient(twoPages()), 'en', store)
    const k = 'bpv:catalog:en:v1'
    const env = JSON.parse(store.getItem(k)!)
    env.t = Date.now() - CATALOG_TTL_MS - 1000
    store.setItem(k, JSON.stringify(env))
    __resetCatalogCache()
    const c2 = pagedClient(twoPages())
    await loadCatalog(c2, 'en', store)
    expect(c2.get).toHaveBeenCalled()
  })

  it('works when storage throws', async () => {
    const out = await loadCatalog(pagedClient(twoPages()), 'en', throwingStore())
    expect(out.length).toBeGreaterThan(0)
  })

  it('returns [] on 204 first page', async () => {
    expect(await loadCatalog(pagedClient([null]), 'fr', memStore())).toEqual([])
  })

  it('shares one promise per language', async () => {
    const client = pagedClient(twoPages())
    const store = memStore()
    const [a, b] = await Promise.all([loadCatalog(client, 'en', store), loadCatalog(client, 'en', store)])
    expect(a).toBe(b)
    expect(client.get).toHaveBeenCalledTimes(2)
  })

  it('does not share across clients, but shares within one', async () => {
    const c1 = pagedClient(twoPages())
    const c2 = pagedClient(twoPages())
    await loadCatalog(c1, 'en', throwingStore())
    await loadCatalog(c2, 'en', throwingStore())
    expect(c1.get).toHaveBeenCalled()
    expect(c2.get).toHaveBeenCalled()
    const n = c1.get.mock.calls.length
    await loadCatalog(c1, 'en', throwingStore())
    expect(c1.get.mock.calls.length).toBe(n)
  })

  it('does not memoize an empty result', async () => {
    const client = pagedClient([null])
    expect(await loadCatalog(client, 'en', memStore())).toEqual([])
    expect(await loadCatalog(client, 'en', memStore())).toEqual([])
    expect(client.get).toHaveBeenCalledTimes(2)
  })

  it('does not share a failed promise', async () => {
    const bad = { get: vi.fn(async () => { throw new Error('x') }) } as any
    await expect(loadCatalog(bad, 'en', memStore())).rejects.toThrow()
    expect((await loadCatalog(pagedClient(twoPages()), 'en', memStore())).length).toBeGreaterThan(0)
  })
})

describe('storage', () => {
  it('safeGet returns null for missing, expired, or corrupt', () => {
    const s = memStore()
    expect(safeGet('a', 1000, s)).toBeNull()
    s.setItem('b', '{not json')
    expect(safeGet('b', 1000, s)).toBeNull()
    safeSet('c', { x: 1 }, s)
    expect(safeGet('c', 1000, s)).toEqual({ x: 1 })
    expect(safeGet('c', -1, s)).toBeNull()
  })
})
