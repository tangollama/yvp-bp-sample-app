import type { ParsedRef, Video } from './types'
import { refsOverlap } from './usfm'

export interface Match {
  score: number
  matched: ParsedRef
}

// Approximate size of a tag, used only to rank specificity (smaller = more specific).
function spanSize(r: ParsedRef): number {
  if (r.chapterStart === undefined) return Number.POSITIVE_INFINITY
  const cs = r.chapterStart
  const ce = r.chapterEnd ?? cs
  if (r.verseStart === undefined) return 10_000 * (ce - cs + 1)
  if (ce === cs) return (r.verseEnd ?? r.verseStart) - r.verseStart + 1
  return 200 * (ce - cs) + 1
}

function scoreTag(tag: ParsedRef, target: ParsedRef): number {
  if (tag.book !== target.book) return 0
  const overlaps = refsOverlap(tag, target)
  if (tag.verseStart !== undefined && overlaps) return 4
  if (tag.chapterStart !== undefined && tag.verseStart === undefined && overlaps) return 3
  if (tag.chapterStart === undefined) return 2
  return 1
}

export function scoreMatch(video: Video, target: ParsedRef): Match | null {
  let best: Match | null = null
  for (const tag of video.passages) {
    const score = scoreTag(tag, target)
    if (score === 0) continue
    if (!best || score > best.score || (score === best.score && spanSize(tag) < spanSize(best.matched))) {
      best = { score, matched: tag }
    }
  }
  return best
}

export function relatedVideos(
  catalog: Video[],
  target: ParsedRef,
  opts: { limit?: number } = {},
): { video: Video; matched: ParsedRef; score: number }[] {
  const out: { video: Video; matched: ParsedRef; score: number }[] = []
  for (const video of catalog) {
    const m = scoreMatch(video, target)
    if (m) out.push({ video, ...m })
  }
  out.sort(
    (a, b) =>
      b.score - a.score ||
      (spanSize(a.matched) === spanSize(b.matched) ? 0 : spanSize(a.matched) < spanSize(b.matched) ? -1 : 1) ||
      a.video.runtime - b.video.runtime,
  )
  return opts.limit === undefined ? out : out.slice(0, opts.limit)
}
