import type { ParsedRef, Video } from '../api/types'
import { relatedVideos } from '../api/match'

export interface FeedItem {
  video: Video
  /** The video's passage tag that matched the seed; absent for fallback items. */
  matched?: ParsedRef
}

const FALLBACK_COUNT = 20

/**
 * Feed order for a seed passage, deduped by video key:
 * 1. related videos scoring >= 2 (best first),
 * 2. score-1 videos (same book, different chapter),
 * 3. if still empty, the first 20 catalog videos.
 * Never empty when the catalog is non-empty.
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
  if (out.length === 0) {
    for (const video of catalog) {
      if (out.length >= FALLBACK_COUNT) break
      push({ video })
    }
  }
  return out
}
