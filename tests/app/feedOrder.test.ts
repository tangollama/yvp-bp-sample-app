import { describe, expect, it } from 'vitest'
import { buildFeed } from '../../src/app/feedOrder'
import { parseRef } from '../../src/api/usfm'
import type { ParsedRef, Video } from '../../src/api/types'

const ref = (u: string) => parseRef(u) as ParsedRef

function vid(key: string, passages: string[], runtime = 100): Video {
  return {
    key,
    title: key,
    description: '',
    passages: passages.map(ref),
    rawPassages: passages,
    runtime,
    thumbnail: '',
    hls: `https://example.test/${key}.m3u8`,
    shareUrl: '',
    lang: 'en',
  }
}

describe('buildFeed', () => {
  const catalog = [
    vid('exo-other-chapter', ['EXO.3.1-5']), // score 1 (same book, no overlap)
    vid('exo-20-verse', ['EXO.20.13']), // score 4
    vid('gen-only', ['GEN.1.1']), // no match
    vid('exo-book', ['EXO']), // score 2
    vid('exo-20-chapter', ['EXO.20']), // score 3
    vid('exo-far', ['EXO.40.1']), // score 1
  ]

  it('puts score >= 2 first (best first), then same-book score-1', () => {
    const keys = buildFeed(catalog, ref('EXO.20')).map((i) => i.video.key)
    expect(keys.slice(0, 3)).toEqual(['exo-20-verse', 'exo-20-chapter', 'exo-book'])
    // Within the score-1 tier, relatedVideos' specificity order applies (smaller tag first).
    expect(keys.slice(3, 5)).toEqual(['exo-far', 'exo-other-chapter'])
  })

  it('then continues with the rest of the catalog in catalog order, unmatched', () => {
    const out = buildFeed(catalog, ref('EXO.20'))
    expect(out.map((i) => i.video.key)).toEqual([
      'exo-20-verse',
      'exo-20-chapter',
      'exo-book',
      'exo-far',
      'exo-other-chapter',
      'gen-only',
    ])
    expect(out[5].matched).toBeUndefined()
  })

  it('carries the matched ref for each related item', () => {
    const first = buildFeed(catalog, ref('EXO.20'))[0]
    expect(first.matched).toEqual(ref('EXO.20.13'))
  })

  it('has no duplicate keys', () => {
    const dup = [...catalog, vid('exo-20-verse', ['EXO.20.13']), vid('exo-far', ['EXO.40.1'])]
    const keys = buildFeed(dup, ref('EXO.20')).map((i) => i.video.key)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys).toContain('exo-20-verse')
  })

  it('uses the whole catalog in catalog order when nothing matches', () => {
    const many = Array.from({ length: 30 }, (_, i) => vid(`gen-${i}`, ['GEN.1.1']))
    const out = buildFeed(many, ref('OBA.1'))
    expect(out).toHaveLength(30)
    expect(out.map((i) => i.video.key)).toEqual(many.map((v) => v.key))
    expect(out.every((i) => i.matched === undefined)).toBe(true)
  })

  it('never returns [] for a non-empty catalog', () => {
    expect(buildFeed([vid('only', [])], ref('OBA.1'))).toHaveLength(1)
  })

  it('returns [] for an empty catalog', () => {
    expect(buildFeed([], ref('GEN.1'))).toEqual([])
  })
})
