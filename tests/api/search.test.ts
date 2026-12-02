import { describe, it, expect, vi } from 'vitest'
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
    expect(res.videos[0].key).toBe('en:4')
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
})
