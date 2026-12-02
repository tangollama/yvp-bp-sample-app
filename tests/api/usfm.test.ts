import { describe, expect, it } from 'vitest'
import {
  clampForFetch,
  formatRef,
  parseHumanRef,
  parseRef,
  refContains,
  refsOverlap,
  toUsfm,
} from '../../src/api/usfm'
import { BOOKS } from '../../src/api/books'

describe('parseRef', () => {
  it('parses book, chapter, verse, and ranges', () => {
    expect(parseRef('PSA')).toEqual({ book: 'PSA' })
    expect(parseRef('GEN.1')).toEqual({ book: 'GEN', chapterStart: 1, chapterEnd: 1 })
    expect(parseRef('GEN.1.26')).toEqual({ book: 'GEN', chapterStart: 1, verseStart: 26, chapterEnd: 1, verseEnd: 26 })
    expect(parseRef('MAT.13.31-32')).toEqual({ book: 'MAT', chapterStart: 13, verseStart: 31, chapterEnd: 13, verseEnd: 32 })
    expect(parseRef('JHN.3.16-4.2')).toEqual({ book: 'JHN', chapterStart: 3, verseStart: 16, chapterEnd: 4, verseEnd: 2 })
  })
  it('rejects nonsense and accepts deuterocanon ids', () => {
    expect(parseRef('nonsense')).toBeNull()
    expect(parseRef('')).toBeNull()
    expect(parseRef('GEN.x')).toBeNull()
    expect(parseRef('WIS.1.1')).toMatchObject({ book: 'WIS' })
    for (const id of ['TOB', 'JDT', '1MA', '2MA', 'WIS', 'SIR', 'BAR']) expect(parseRef(id)).toEqual({ book: id })
  })
})

describe('toUsfm', () => {
  it('round-trips', () => {
    for (const s of ['PSA', 'GEN.1', 'GEN.1.26', 'MAT.13.31-32', 'JHN.3.16-4.2']) {
      expect(toUsfm(parseRef(s)!)).toBe(s)
    }
  })
})

describe('clampForFetch', () => {
  it('returns a short verse reference the passage API accepts', () => {
    expect(clampForFetch(parseRef('JHN.3.16-4.2')!)).toBe('JHN.3.16')
    expect(clampForFetch(parseRef('PSA')!)).toBe('PSA.1.1-3')
    expect(clampForFetch(parseRef('GEN.1')!)).toBe('GEN.1.1-3')
    expect(clampForFetch(parseRef('GEN.1.26-28')!)).toBe('GEN.1.26-28')
  })
})

describe('parseHumanRef', () => {
  it('parses English names and aliases', () => {
    expect(parseHumanRef('John 3')).toEqual(parseRef('JHN.3'))
    expect(parseHumanRef('1 cor 13:4-5')).toEqual(parseRef('1CO.13.4-5'))
    expect(parseHumanRef('Genesis')).toEqual(parseRef('GEN'))
    expect(parseHumanRef('forgiveness')).toBeNull()
  })
})

describe('formatRef', () => {
  const name = (b: string) => (b === 'GEN' ? 'Genesis' : b)
  it('formats with en dash', () => {
    expect(formatRef(parseRef('GEN.1.26-28')!, name)).toBe('Genesis 1:26–28')
    expect(formatRef(parseRef('GEN.1.26')!, name)).toBe('Genesis 1:26')
    expect(formatRef(parseRef('GEN.1')!, name)).toBe('Genesis 1')
    expect(formatRef(parseRef('GEN')!, name)).toBe('Genesis')
    expect(formatRef(parseRef('GEN.1.26-2.3')!, name)).toBe('Genesis 1:26–2:3')
  })
})

describe('overlap and containment', () => {
  it('detects overlap', () => {
    expect(refsOverlap(parseRef('EXO.20')!, parseRef('EXO.20.13')!)).toBe(true)
    expect(refsOverlap(parseRef('EXO.20.1-3')!, parseRef('EXO.20.13')!)).toBe(false)
    expect(refsOverlap(parseRef('EXO.20')!, parseRef('GEN.1')!)).toBe(false)
  })
  it('detects containment', () => {
    expect(refContains(parseRef('PSA')!, parseRef('PSA.23.1')!)).toBe(true)
    expect(refContains(parseRef('PSA.23.1')!, parseRef('PSA')!)).toBe(false)
    expect(refContains(parseRef('GEN.1')!, parseRef('GEN.2.1')!)).toBe(false)
  })
  it('is reflexive for whole-chapter and whole-book refs', () => {
    expect(refContains(parseRef('GEN.1')!, parseRef('GEN.1')!)).toBe(true)
    expect(refContains(parseRef('PSA.23')!, parseRef('PSA.23')!)).toBe(true)
    expect(refContains(parseRef('PSA')!, parseRef('PSA')!)).toBe(true)
    expect(refContains(parseRef('GEN.1')!, parseRef('GEN.1.5')!)).toBe(true)
    expect(refsOverlap(parseRef('GEN.1')!, parseRef('GEN.1')!)).toBe(true)
    expect(refsOverlap(parseRef('PSA')!, parseRef('PSA')!)).toBe(true)
  })
})

describe('BOOKS', () => {
  it('has 66 Protestant books', () => {
    expect(BOOKS).toHaveLength(66)
    expect(BOOKS.find(b => b.id === 'PSA')!.chapters).toBe(150)
  })
})
