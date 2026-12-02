import type { ParsedRef, Video } from '../api/types'
import { relatedVideos } from '../api/match'

export interface FeedItem {
  video: Video
  /** The video's passage tag that matched the seed; absent for fallback items. */
  matched?: ParsedRef
}

/**
 * Feed order for a seed passage, deduped by video key:
 * 1. related videos scoring >= 2 (best first),
 * 2. score-1 videos (same book, different chapter),
 * 3. the rest of the catalog, in catalog order (no `matched`).
 * Never empty when the catalog is non-empty. The page repeats it once.
 */
export function buildFeed(catalog: Video[], seed: ParsedRef): FeedItem[] {
  const related = relatedVideos(catalog, seed)
  const ordered = [
    ...related.filter((r) => r.score >= 2),
    ...related.filter((r) => r.score === 1 && r.matched.book === seed.book),
  ]
  const out: FeedItem[] = []
  const seen = new Set<string>()
  const push = (item: FeedItem) => {
    if (seen.has(item.video.key)) return
    seen.add(item.video.key)
    out.push(item)
  }
  for (const { video, matched } of ordered) push({ video, matched })
  for (const video of catalog) push({ video })
  return out
}
