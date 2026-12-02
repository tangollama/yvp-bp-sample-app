import type { Client } from './http'
import type { Lang, RawVideo, Video } from './types'
import { normalizeVideo } from './normalize'
import { CATALOG_TTL_MS } from './config'
import { safeGet, safeSet } from './storage'

interface Page {
  data?: RawVideo[]
  next_page_token?: string | null
}

// Shared per Client (one client per app key), so one key's result never leaks to another.
let inflight = new WeakMap<Client, Map<Lang, Promise<Video[]>>>()

/** Test-only: forget the shared per-language promises. */
export function __resetCatalogCache(): void {
  inflight = new WeakMap()
}

async function fetchAll(client: Client, lang: Lang): Promise<Video[]> {
  const out: Video[] = []
  let token: string | undefined
  do {
    const query: Record<string, string> = { page_size: '99' }
    if (token) query.page_token = token
    const page = await client.get<Page>('/videos', { lang, query })
    if (!page) break
    for (const raw of page.data ?? []) {
      const v = normalizeVideo(raw, lang)
      if (v) out.push(v)
    }
    token = page.next_page_token || undefined
  } while (token)
  return out
}

export function loadCatalog(client: Client, lang: Lang, store?: Storage): Promise<Video[]> {
  let perClient = inflight.get(client)
  if (!perClient) inflight.set(client, (perClient = new Map()))
  const map = perClient
  const shared = map.get(lang)
  if (shared) return shared
  const key = `bpv:catalog:${lang}:v1`
  const p = (async () => {
    const cached = safeGet<Video[]>(key, CATALOG_TTL_MS, store)
    if (cached) return cached
    const videos = await fetchAll(client, lang)
    if (videos.length) safeSet(key, videos, store)
    return videos
  })()
  map.set(lang, p)
  const evict = () => {
    if (map.get(lang) === p) map.delete(lang)
  }
  // Failures and empty results (unlicensed key / 204) are not memoized.
  p.then((v) => v.length || evict(), evict)
  return p
}
