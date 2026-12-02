import { parseRef } from './usfm'
import type { Lang, ParsedRef, RawVideo, Video } from './types'

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

/**
 * Key that survives refetches (the API `id` is a per-request signed token).
 * Preference: legacy numeric id in the HLS path, numeric id in share_url,
 * then the asset UUID from the thumbnail or HLS URL. Null when none is found.
 */
export function stableKey(raw: RawVideo, lang: Lang): string | null {
  const hls = raw.playback_sources?.find((s) => s.format === 'hls')?.url ?? ''
  const thumb = raw.thumbnail?.url ?? ''
  const numeric =
    /\/legacy\/videos\/videos\/(\d+)\//.exec(hls)?.[1] ?? /\/videos\/(\d+)(?:[/?#]|$)/.exec(raw.share_url ?? '')?.[1]
  if (numeric) return `${lang}:${numeric}`
  const uuid = UUID.exec(thumb)?.[0] ?? UUID.exec(hls)?.[0]
  // Never fall back to raw.id: it is a per-request signed token, not stable.
  return uuid ? `${lang}:${uuid.toLowerCase()}` : null
}

export function normalizeVideo(raw: RawVideo, lang: Lang): Video | null {
  const hls = raw.playback_sources?.find((s) => s.format === 'hls')?.url
  if (!hls) return null
  const key = stableKey(raw, lang)
  if (!key) return null
  const rawPassages = raw.passage_ids ?? []
  const passages = rawPassages.map(parseRef).filter((p): p is ParsedRef => p !== null)
  const preview = raw.playback_preview_sources?.find((s) => s.format === 'mp4')?.url
  return {
    key,
    title: raw.title ?? '',
    description: raw.description ?? '',
    passages,
    rawPassages,
    runtime: raw.runtime ?? 0,
    thumbnail: raw.thumbnail?.url ?? '',
    hls,
    ...(preview ? { preview } : {}),
    shareUrl: raw.share_url ?? '',
    lang,
  }
}
