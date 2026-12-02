import { BOOK_IDS, bookIdFromName } from './books'
import type { ParsedRef } from './types'

const INF = Number.POSITIVE_INFINITY
const num = (s: string) => parseInt(s, 10)

export function parseRef(usfm: string): ParsedRef | null {
  const m = /^([1-3]?[A-Z]{2,3}|[1-3][A-Z0-9]{2})(?:\.(\d+)(?:\.(\d+))?(?:-(\d+)(?:\.(\d+))?)?)?$/.exec(usfm.trim())
  if (!m || !BOOK_IDS.has(m[1])) return null
  const [, book, c, v, a, bb] = m
  if (c === undefined) return { book }
  const cs = num(c)
  if (v === undefined) {
    // chapter only, optionally a chapter range (GEN.1-3)
    return { book, chapterStart: cs, chapterEnd: a !== undefined && bb === undefined ? num(a) : cs }
  }
  const vs = num(v)
  if (a === undefined) return { book, chapterStart: cs, verseStart: vs, chapterEnd: cs, verseEnd: vs }
  if (bb === undefined) return { book, chapterStart: cs, verseStart: vs, chapterEnd: cs, verseEnd: num(a) }
  return { book, chapterStart: cs, verseStart: vs, chapterEnd: num(a), verseEnd: num(bb) }
}

export function toUsfm(r: ParsedRef): string {
  if (r.chapterStart === undefined) return r.book
  const { chapterStart: cs, verseStart: vs, chapterEnd: ce = cs, verseEnd: ve } = r
  if (vs === undefined) return ce === cs ? `${r.book}.${cs}` : `${r.book}.${cs}-${ce}`
  if (ce === cs) return ve === undefined || ve === vs ? `${r.book}.${cs}.${vs}` : `${r.book}.${cs}.${vs}-${ve}`
  return `${r.book}.${cs}.${vs}-${ce}.${ve}`
}

export function formatRef(r: ParsedRef, bookName: (book: string) => string): string {
  const name = bookName(r.book)
  if (r.chapterStart === undefined) return name
  const { chapterStart: cs, verseStart: vs, chapterEnd: ce = cs, verseEnd: ve } = r
  if (vs === undefined) return ce === cs ? `${name} ${cs}` : `${name} ${cs}–${ce}`
  if (ce === cs) return ve === undefined || ve === vs ? `${name} ${cs}:${vs}` : `${name} ${cs}:${vs}–${ve}`
  return `${name} ${cs}:${vs}–${ce}:${ve}`
}

export function parseHumanRef(input: string): ParsedRef | null {
  const m = /^\s*((?:[1-3]\s*)?[a-z][a-z .]*?)\s*(?:(\d+)(?:\s*[:.]\s*(\d+))?(?:\s*[-–—]\s*(\d+)(?:\s*[:.]\s*(\d+))?)?)?\s*$/i.exec(input)
  if (!m) return null
  const book = bookIdFromName(m[1])
  if (!book) return null
  const [, , c, v, a, bb] = m
  if (c === undefined) return { book }
  const cs = num(c)
  if (v === undefined) return { book, chapterStart: cs, chapterEnd: a !== undefined ? num(a) : cs }
  const vs = num(v)
  if (a === undefined) return { book, chapterStart: cs, verseStart: vs, chapterEnd: cs, verseEnd: vs }
  if (bb === undefined) return { book, chapterStart: cs, verseStart: vs, chapterEnd: cs, verseEnd: num(a) }
  return { book, chapterStart: cs, verseStart: vs, chapterEnd: num(a), verseEnd: num(bb) }
}

// Passage API accepts short verse ranges: whole books/chapters fetch the first 3 verses,
// cross-chapter ranges fetch only their first verse.
export function clampForFetch(r: ParsedRef): string {
  const cs = r.chapterStart ?? 1
  if (r.verseStart === undefined) return `${r.book}.${cs}.1-3`
  const ce = r.chapterEnd ?? cs
  if (ce !== cs) return `${r.book}.${cs}.${r.verseStart}`
  return toUsfm({ ...r, chapterEnd: cs })
}

type Pos = [number, number]
function span(r: ParsedRef): [Pos, Pos] {
  if (r.chapterStart === undefined) return [[1, 1], [INF, INF]]
  const ce = r.chapterEnd ?? r.chapterStart
  return [
    [r.chapterStart, r.verseStart ?? 1],
    [ce, r.verseEnd ?? INF],
  ]
}
// Explicit comparison: INF - INF would be NaN, so never subtract the verse terms.
const cmp = (a: Pos, b: Pos) =>
  a[0] !== b[0] ? (a[0] < b[0] ? -1 : 1) : a[1] === b[1] ? 0 : a[1] < b[1] ? -1 : 1

export function refContains(outer: ParsedRef, inner: ParsedRef): boolean {
  if (outer.book !== inner.book) return false
  const [os, oe] = span(outer)
  const [is, ie] = span(inner)
  return cmp(os, is) <= 0 && cmp(ie, oe) <= 0
}

export function refsOverlap(a: ParsedRef, b: ParsedRef): boolean {
  if (a.book !== b.book) return false
  const [as, ae] = span(a)
  const [bs, be] = span(b)
  return cmp(as, be) <= 0 && cmp(bs, ae) <= 0
}
