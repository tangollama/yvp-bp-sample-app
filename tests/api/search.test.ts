import { describe, it, expect, vi } from 'vitest'
import { ApiError } from '../../src/api/http'
import { searchAll } from '../../src/api/search'
import type { Client } from '../../src/api/http'
import type { Video, RawVideo } from '../../src/api/types'

const vid = (n: number, title: string, description = ''): Video => ({
  key: `en:${n}`, title, description, passages: [], rawPassages: [], runtime: 1,
  thumbnail: '', hls: '', shareUrl: '', lang: 'en',
})
const raw = (n: number): RawVideo => ({ id: `tok${n}`, share_url: `https://x.test/videos/${n}` })
const catalog = [vid(1, 'Grace Overview'), vid(2, 'Grace in Action'), vid(3, 'Love', 'about grace too'), vid(4, 'Other')]

function mock(routes: Record<string, any>): Client & { get: ReturnType<typeof vi.fn> } {
  return {
    get: vi.fn(async (path: string) => {
      const r = routes[path.startsWith('/videos/') ? '/videos/' : path]
      if (r instanceof Error) throw r
      return typeof r === 'function' ? r(path) : (r ?? null)
    }),
  } as any
}

describe('searchAll', () => {
  it('returns a ref without any network call', async () => {
    const c = mock({})
    const res = await searchAll(c, catalog, 'John 3', 'en', 1)
    expect(res.ref).toMatchObject({ book: 'JHN', chapterStart: 3 })
    expect(c.get).not.toHaveBeenCalled()
  })

  it('merges title then local hits, deduped', async () => {
    const c = mock({
      '/search-unified': { verses: [], videos: [] },
      '/search-videos': { videos: [raw(2)] },
    })
    const res = await searchAll(c, catalog, 'grace', 'en', 1)
    expect(res.videos.map((v) => v.key)).toEqual(['en:2', 'en:1', 'en:3'])
  })

  it('puts unified hits first and encodes ids', async () => {
    const c = mock({
      '/search-unified': { verses: [{ reference: 'JHN.3.16' }], videos: [{ id: 'a/b+c' }] },
      '/search-videos': { videos: [raw(2)] },
      '/videos/': raw(4),
    })
    const res = await searchAll(c, catalog, 'grace', 'en', 1)
    expect(res.videos.map((v) => v.key)).toEqual(['en:4', 'en:2', 'en:1', 'en:3'])
    expect(res.verses).toEqual([{ usfm: 'JHN.3.16' }])
    expect(c.get).toHaveBeenCalledWith('/videos/a%2Fb%2Bc', { lang: 'en' })
  })

  it('survives one source rejecting', async () => {
    const c = mock({
      '/search-unified': new Error('boom'),
      '/search-videos': { videos: [raw(2)] },
    })
    const res = await searchAll(c, catalog, 'grace', 'en', 1)
    expect(res.videos.map((v) => v.key)).toEqual(['en:2', 'en:1', 'en:3'])
    expect(res.verses).toEqual([])
  })

  it('trims verses to 10', async () => {
    const verses = Array.from({ length: 15 }, (_, i) => ({ reference: `JHN.3.${i + 1}` }))
    const c = mock({ '/search-unified': { verses, videos: [] }, '/search-videos': { videos: [] } })
    const res = await searchAll(c, catalog, 'zzz', 'en', 1)
    expect(res.verses).toHaveLength(10)
  })

  it('tolerates a failing /videos/{id} lookup', async () => {
    const c = mock({
      '/search-unified': { verses: [], videos: [{ id: 'a' }, { id: 'b' }] },
      '/search-videos': { videos: [] },
      '/videos/': (path: string) => {
        if (path === '/videos/a') throw new Error('nope')
        return raw(4)
      },
    })
    const res = await searchAll(c, catalog, 'zzz', 'en', 1)
    expect(res.videos.map((v) => v.key)).toEqual(['en:4'])
  })

  it('survives the title source rejecting', async () => {
    const c = mock({
      '/search-unified': { verses: [{ reference: 'JHN.3.16' }], videos: [] },
      '/search-videos': new Error('boom'),
    })
    const res = await searchAll(c, catalog, 'grace', 'en', 1)
    expect(res.videos.map((v) => v.key)).toEqual(['en:1', 'en:2', 'en:3'])
    expect(res.verses).toEqual([{ usfm: 'JHN.3.16' }])
  })

  it('rethrows when both network sources reject', async () => {
    const err = new ApiError(500)
    const c = mock({ '/search-unified': err, '/search-videos': new Error('other') })
    await expect(searchAll(c, catalog, 'grace', 'en', 1)).rejects.toBe(err)
  })

  it('returns nothing for blank queries without network calls', async () => {
    const c = mock({})
    expect(await searchAll(c, catalog, '   ', 'en', 1)).toEqual({ videos: [], verses: [] })
    expect(c.get).not.toHaveBeenCalled()
  })

  it('trims the query and sends lang and unified params on every call', async () => {
    const c = mock({
      '/search-unified': { verses: [], videos: [{ id: 'a' }] },
      '/search-videos': { videos: [] },
      '/videos/': raw(4),
    })
    await searchAll(c, catalog, '  grace  ', 'es', 7)
    for (const call of c.get.mock.calls) expect(call[1].lang).toBe('es')
    const u = c.get.mock.calls.find((x) => x[0] === '/search-unified')![1]
    expect(u.query).toEqual({
      query: 'grace',
      bible_id: '7',
      'language_ranges[]': ['es'],
      'fields[]': ['verses', 'videos'],
    })
    const t = c.get.mock.calls.find((x) => x[0] === '/search-videos')![1]
    expect(t.query).toEqual({ query: 'grace' })
  })

  it('dedupes a video in both unified and title results at the unified position', async () => {
    const c = mock({
      '/search-unified': { verses: [], videos: [{ id: 'a' }] },
      '/search-videos': { videos: [raw(4), raw(2)] },
      '/videos/': raw(2),
    })
    const res = await searchAll(c, catalog, 'grace', 'en', 1)
    expect(res.videos.map((v) => v.key)).toEqual(['en:2', 'en:4', 'en:1', 'en:3'])
  })

  it('caps and dedupes /videos/{id} lookups', async () => {
    const ids = [...Array.from({ length: 12 }, (_, i) => ({ id: `id${i}` })), { id: 'id0' }]
    const c = mock({
      '/search-unified': { verses: [], videos: ids },
      '/search-videos': { videos: [] },
      '/videos/': raw(4),
    })
    await searchAll(c, catalog, 'zzz', 'en', 1)
    const lookups = c.get.mock.calls.filter((x) => x[0].startsWith('/videos/'))
    expect(lookups).toHaveLength(10)
    expect(new Set(lookups.map((x) => x[0])).size).toBe(10)
  })
})
