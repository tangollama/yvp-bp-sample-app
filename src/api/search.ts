import type { Client } from './http'
import { stableKey } from './normalize'
import { parseHumanRef } from './usfm'
import type { Lang, ParsedRef, RawVideo, Video } from './types'

interface UnifiedResponse {
  verses?: { reference: string }[]
  videos?: { id: string }[]
}

const MAX_VERSES = 10
const MAX_VIDEO_LOOKUPS = 10

export async function searchAll(
  client: Client,
  catalog: Video[],
  query: string,
  lang: Lang,
  bibleId: number,
): Promise<{ ref?: ParsedRef; videos: Video[]; verses: { usfm: string }[] }> {
  query = query.trim()
  if (!query) return { videos: [], verses: [] }
  const ref = parseHumanRef(query)
  if (ref) return { ref, videos: [], verses: [] }

  const byKey = new Map(catalog.map((v) => [v.key, v]))
  const fromRaw = (raw: RawVideo | null): Video | undefined => {
    const key = raw ? stableKey(raw, lang) : null
    return key ? byKey.get(key) : undefined
  }

  const unified = client.get<UnifiedResponse>('/search-unified', {
    lang,
    query: {
      query,
      bible_id: String(bibleId),
      'language_ranges[]': [lang],
      'fields[]': ['verses', 'videos'],
    },
  })

  const unifiedVideos = unified.then(async (u) => {
    const ids = [...new Set((u?.videos ?? []).map((v) => v.id))].slice(0, MAX_VIDEO_LOOKUPS)
    const raws = await Promise.allSettled(
      ids.map((id) => client.get<RawVideo>(`/videos/${encodeURIComponent(id)}`, { lang })),
    )
    return raws.flatMap((r) => (r.status === 'fulfilled' ? [fromRaw(r.value)] : []))
  })

  const titleVideos = client
    .get<{ videos?: RawVideo[] }>('/search-videos', { lang, query: { query } })
    .then((r) => (r?.videos ?? []).map(fromRaw))

  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const local = catalog.filter((v) => {
    const hay = `${v.title} ${v.description}`.toLowerCase()
    return words.length > 0 && words.every((w) => hay.includes(w))
  })

  const [u, uv, tv] = await Promise.allSettled([unified, unifiedVideos, titleVideos])

  // Both network sources down: surface the error instead of a fake empty result.
  if (u.status === 'rejected' && tv.status === 'rejected') throw u.reason

  const seen = new Set<string>()
  const videos: Video[] = []
  const groups = [
    uv.status === 'fulfilled' ? uv.value : [],
    tv.status === 'fulfilled' ? tv.value : [],
    local,
  ]
  for (const g of groups) {
    for (const v of g) {
      if (v && !seen.has(v.key)) {
        seen.add(v.key)
        videos.push(v)
      }
    }
  }

  const verses =
    u.status === 'fulfilled'
      ? (u.value?.verses ?? []).slice(0, MAX_VERSES).map((v) => ({ usfm: v.reference }))
      : []

  return { videos, verses }
}
