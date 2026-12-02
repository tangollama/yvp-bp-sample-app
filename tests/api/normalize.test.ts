import { describe, expect, it } from 'vitest'
import fixture from '../fixtures/videos.sample.json'
import { normalizeVideo, stableKey } from '../../src/api/normalize'
import type { RawVideo } from '../../src/api/types'

const raws = fixture.data as unknown as RawVideo[]
const find = (t: string) => raws.find((r) => r.title === t)!
const sixth = find('6th Commandment: Do Not Kill')
const plot = find('Plot')
const psalms = find('The Book of Psalms')
const handEdited = raws.find((r) => r.title!.includes('hand-edited'))!

describe('stableKey', () => {
  it('uses the numeric video id', () => {
    expect(stableKey(sixth, 'en')).toMatch(/^en:\d+$/)
  })
  it('falls back to the asset uuid', () => {
    expect(stableKey(handEdited, 'en')).toMatch(/^en:[0-9a-f-]{36}$/)
  })
  it('returns null when no stable identifier exists', () => {
    const bare: RawVideo = {
      ...sixth,
      share_url: 'https://www.bible.com/en/videos',
      thumbnail: { url: 'https://cdn.youversion.com/video-images/TOKEN/thumb.jpg' },
      playback_sources: [{ url: 'https://cdn.youversion.com/video-assets/TOKEN/playlist.m3u8', format: 'hls' }],
    }
    expect(stableKey(bare, 'en')).toBeNull()
    expect(normalizeVideo(bare, 'en')).toBeNull()
  })
  it('ignores the per-fetch id', () => {
    expect(stableKey({ ...sixth, id: 'different-id' }, 'en')).toBe(stableKey(sixth, 'en'))
  })
})

describe('normalizeVideo', () => {
  it('returns empty passages when there are none', () => {
    expect(normalizeVideo(plot, 'en')!.passages).toEqual([])
    expect(normalizeVideo({ ...plot, passage_ids: [] }, 'en')!.passages).toEqual([])
  })
  it('parses a book-only tag', () => {
    expect(normalizeVideo(psalms, 'en')!.passages[0]).toEqual({ book: 'PSA' })
  })
  it('sets preview only on the preview record', () => {
    const withPreview = raws.filter((r) => normalizeVideo(r, 'en')!.preview)
    expect(withPreview).toEqual([sixth])
    expect(normalizeVideo(sixth, 'en')!.preview).toMatch(/preview\.mp4$/)
  })
  it('drops unparseable passage ids without throwing', () => {
    const v = normalizeVideo({ ...sixth, passage_ids: ['EXO.20.13', 'garbage', 'XXX.1'] }, 'en')!
    expect(v.passages).toHaveLength(1)
    expect(v.rawPassages).toEqual(['EXO.20.13', 'garbage', 'XXX.1'])
  })
  it('maps core fields', () => {
    const v = normalizeVideo(sixth, 'en')!
    expect(v.hls).toMatch(/playlist\.m3u8$/)
    expect(v.shareUrl).toBe(sixth.share_url)
    expect(v.lang).toBe('en')
    expect(v.runtime).toBe(sixth.runtime)
  })
  it('returns null without an hls source', () => {
    expect(normalizeVideo({ ...sixth, playback_sources: [] }, 'en')).toBeNull()
    expect(normalizeVideo({ ...sixth, playback_sources: null }, 'en')).toBeNull()
  })
  it('normalizes the Spanish record', () => {
    const es = raws.find((r) => r.language_tag === 'es')!
    const v = normalizeVideo(es, 'es')!
    expect(v.lang).toBe('es')
    expect(v.key).toMatch(/^es:\d+$/)
  })
})
