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
  it('drops script (any case) and removes handlers', () => {
    expect(sanitizeHtml('<div>a<script>alert(1)</script><SCRIPT>x()</SCRIPT>b</div>')).toBe('<div>ab</div>')
    expect(sanitizeHtml('<div onclick="x()" class="p">a</div>')).toBe('<div class="p">a</div>')
  })
  it('removes svg animation vectors', () => {
    const out = sanitizeHtml('<div><svg><a><animate attributeName="href" values="javascript:alert(1)"/></a></svg>ok</div>')
    expect(out).toBe('<div>ok</div>')
  })
  it('removes remote images', () => {
    expect(sanitizeHtml('<div><img src=//x>t</div>')).toBe('<div>t</div>')
  })
  it('keeps link text but drops the link', () => {
    const out = sanitizeHtml('<div><a href="java&#9;script:alert(1)">text</a></div>')
    expect(out).toBe('<div>text</div>')
  })
  it('drops style attrs and elements', () => {
    expect(sanitizeHtml('<div style="x">a<style>*{}</style></div>')).toBe('<div>a</div>')
  })
  it('round-trips real verse markup', () => {
    const h = '<div class="p"><span class="yv-v" v="1"></span><span class="yv-vlbl">1</span> text <span class="nd">Lord</span></div>'
    expect(sanitizeHtml(h)).toBe(h)
  })
})
