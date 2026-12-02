import type { ParsedRef } from '../api/types'
import { toUsfm } from '../api/usfm'

/** 222 -> "3:42", 3725 -> "1:02:05". Empty string for zero or invalid input. */
export function formatRuntime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return ''
  const s = Math.round(seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/**
 * Reader path for a ref. Verse refs go to the verse (the reader scrolls to and
 * highlights it); a cross-chapter verse range goes to its first verse;
 * chapter and book refs go to the (first) chapter.
 */
export function readPath(r: ParsedRef): string {
  const cs = r.chapterStart ?? 1
  if (r.verseStart === undefined) return `/read/${r.book}.${cs}`
  if ((r.chapterEnd ?? cs) !== cs) return `/read/${r.book}.${cs}.${r.verseStart}`
  return `/read/${toUsfm({ ...r, chapterEnd: cs })}`
}

const isVerseRange = (r: ParsedRef) =>
  r.chapterStart !== undefined && r.verseStart !== undefined && (r.chapterEnd ?? r.chapterStart) === r.chapterStart

/**
 * Collapse a video's passage tags for display: verse refs in the same chapter
 * that touch or overlap become one range (NUM.35.6, NUM.35.7 -> NUM.35.6-7).
 * Order is first-seen; exact duplicates are dropped. Input is not mutated.
 */
export function mergePassages(refs: ParsedRef[]): ParsedRef[] {
  const out: ParsedRef[] = []
  const seen = new Set<string>()
  for (const r of refs) {
    if (isVerseRange(r)) {
      const vs = r.verseStart!
      const ve = r.verseEnd ?? vs
      const host = out.find(
        (o) =>
          isVerseRange(o) &&
          o.book === r.book &&
          o.chapterStart === r.chapterStart &&
          vs <= (o.verseEnd ?? o.verseStart!) + 1 &&
          ve >= o.verseStart! - 1,
      )
      if (host) {
        host.verseStart = Math.min(host.verseStart!, vs)
        host.verseEnd = Math.max(host.verseEnd ?? host.verseStart!, ve)
        continue
      }
    }
    const key = toUsfm(r)
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ ...r })
  }
  return out
}
