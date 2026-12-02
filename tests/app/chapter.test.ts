import { describe, expect, it } from 'vitest'
import { adjacentChapter, chapterOf, pickRailItems, sanitizeHtml } from '../../src/app/chapter'
import type { ParsedRef, Video } from '../../src/api/types'

describe('adjacentChapter', () => {
  it('moves within a book', () => {
    expect(adjacentChapter({ book: 'GEN', chapter: 5 }, 1)).toEqual({ book: 'GEN', chapter: 6 })
    expect(adjacentChapter({ book: 'GEN', chapter: 5 }, -1)).toEqual({ book: 'GEN', chapter: 4 })
  })
  it('crosses book boundaries', () => {
    expect(adjacentChapter({ book: 'EXO', chapter: 1 }, -1)).toEqual({ book: 'GEN', chapter: 50 })
    expect(adjacentChapter({ book: 'GEN', chapter: 50 }, 1)).toEqual({ book: 'EXO', chapter: 1 })
    expect(adjacentChapter({ book: 'MAL', chapter: 4 }, 1)).toEqual({ book: 'MAT', chapter: 1 })
  })
  it('stops at the ends', () => {
    expect(adjacentChapter({ book: 'GEN', chapter: 1 }, -1)).toBeNull()
    expect(adjacentChapter({ book: 'REV', chapter: 22 }, 1)).toBeNull()
  })
})

describe('chapterOf', () => {
  it('defaults to chapter 1 for a whole book', () => {
    expect(chapterOf({ book: 'JHN' })).toEqual({ book: 'JHN', chapter: 1 })
    expect(chapterOf({ book: 'JHN', chapterStart: 3, verseStart: 16 } as ParsedRef)).toEqual({ book: 'JHN', chapter: 3 })
  })
})

describe('pickRailItems', () => {
  const mk = (score: number, n: number) =>
    Array.from({ length: n }, (_, i) => ({
      video: { key: `${score}-${i}` } as Video,
      matched: { book: 'GEN' } as ParsedRef,
      score,
    }))
  it('uses only strong matches when there are enough', () => {
    const out = pickRailItems([...mk(4, 3), ...mk(2, 5), ...mk(1, 20)])
    expect(out).toHaveLength(8)
    expect(out.every((i) => i.score >= 2)).toBe(true)
  })
  it('tops up with score-1 to 6', () => {
    const out = pickRailItems([...mk(3, 2), ...mk(1, 20)])
    expect(out).toHaveLength(6)
    expect(out.slice(0, 2).every((i) => i.score === 3)).toBe(true)
  })
  it('caps at 24', () => {
    expect(pickRailItems(mk(4, 40))).toHaveLength(24)
  })
})

describe('sanitizeHtml', () => {
  it('strips scripts, handlers and javascript urls but keeps verse markup', () => {
    const out = sanitizeHtml(
      '<div class="p"><span class="yv-v" v="1" onclick="x()"></span><span class="yv-vlbl">1</span> Hi<script>alert(1)</script><a href="javascript:alert(1)">a</a><img src=x onerror="y()"></div>',
    )
    expect(out).not.toMatch(/script|onclick|onerror|javascript:/i)
    expect(out).toContain('class="yv-v"')
    expect(out).toContain('v="1"')
    expect(out).toContain('Hi')
  })
})
