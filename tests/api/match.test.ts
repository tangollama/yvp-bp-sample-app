import { describe, expect, it } from 'vitest'
import { relatedVideos, scoreMatch } from '../../src/api/match'
import { parseRef } from '../../src/api/usfm'
import type { Video } from '../../src/api/types'

const ref = (s: string) => parseRef(s)!
const vid = (key: string, tags: string[], runtime = 100): Video => ({
  key,
  title: key,
  description: '',
  passages: tags.map(ref),
  rawPassages: tags,
  runtime,
  thumbnail: '',
  hls: '',
  shareUrl: '',
  lang: 'en',
})

describe('scoreMatch', () => {
  const target = ref('EXO.20')
  it('scores verse tag inside chapter target as 4', () => {
    expect(scoreMatch(vid('a', ['EXO.20.13']), target)?.score).toBe(4)
  })
  it('scores chapter tag as 3', () => {
    expect(scoreMatch(vid('a', ['EXO.20']), target)?.score).toBe(3)
  })
  it('scores book tag as 2', () => {
    expect(scoreMatch(vid('a', ['EXO']), target)?.score).toBe(2)
  })
  it('scores other same-book tag as 1', () => {
    expect(scoreMatch(vid('a', ['EXO.3']), target)?.score).toBe(1)
  })
  it('excludes other books', () => {
    expect(scoreMatch(vid('a', ['GEN.1']), target)).toBeNull()
  })
  it('scores verse target vs overlapping verse tag as 4', () => {
    expect(scoreMatch(vid('a', ['EXO.20.1-17']), ref('EXO.20.13'))?.score).toBe(4)
  })
  it('scores chapter tag for verse target as 3', () => {
    expect(scoreMatch(vid('a', ['EXO.20']), ref('EXO.20.13'))?.score).toBe(3)
  })
  it('matched is the passage that produced the score', () => {
    const m = scoreMatch(vid('a', ['GEN.1', 'EXO', 'EXO.20.13']), target)!
    expect(m.matched).toEqual(ref('EXO.20.13'))
  })
})

describe('relatedVideos', () => {
  it('orders by score then specificity', () => {
    const cat = [vid('book', ['EXO']), vid('range', ['EXO.20.1-17']), vid('verse', ['EXO.20.13'])]
    expect(relatedVideos(cat, ref('EXO.20.13')).map((r) => r.video.key)).toEqual(['verse', 'range', 'book'])
  })
  it('breaks ties by shorter runtime', () => {
    const cat = [vid('long', ['EXO.20'], 300), vid('short', ['EXO.20'], 60)]
    expect(relatedVideos(cat, ref('EXO.20')).map((r) => r.video.key)).toEqual(['short', 'long'])
  })
  it('returns [] when nothing matches', () => {
    expect(relatedVideos([vid('a', ['GEN.1'])], ref('OBA.1'))).toEqual([])
  })
  it('returns [] for empty catalog', () => {
    expect(relatedVideos([], ref('OBA.1'))).toEqual([])
  })
  it('honors limit', () => {
    const cat = [vid('a', ['EXO.20']), vid('b', ['EXO'])]
    expect(relatedVideos(cat, ref('EXO.20'), { limit: 1 })).toHaveLength(1)
  })
})
