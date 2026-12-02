import type { Lang } from './types'
import { API_BASE, APP_KEY_HEADER } from './config'

export class ApiError extends Error {
  status: number
  constructor(status: number, message?: string) {
    super(message ?? `API request failed with status ${status}`)
    this.name = 'ApiError'
    this.status = status
  }
}

export class RateLimitError extends ApiError {
  constructor(message = 'Rate limit exceeded') {
    super(429, message)
    this.name = 'RateLimitError'
  }
}

export interface Client {
  /**
   * GET `path` (relative to the API base).
   *
   * Query convention: array values are encoded as repeated `name[]=v` pairs,
   * e.g. `{ fields: ['verses','videos'] }` -> `fields[]=verses&fields[]=videos`.
   * A key that already ends in `[]` is used as-is (no second `[]`).
   * Identical calls (same lang + path + sorted query) share one promise,
   * in flight and after resolving; rejected promises are evicted.
   * Resolves `null` on 204. On 429 waits `Retry-After` seconds (default 1s)
   * and retries once, then rejects `RateLimitError`.
   */
  get<T>(
    path: string,
    opts?: { lang?: Lang; query?: Record<string, string | string[]> },
  ): Promise<T | null>
}

const DEFAULT_RETRY_AFTER_S = 1

export function createClient(opts: {
  appKey: string
  base?: string
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}): Client {
  const base = opts.base ?? API_BASE
  const fetchImpl = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a))
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const cache = new Map<string, Promise<unknown>>()

  function queryString(query: Record<string, string | string[]> = {}): string {
    const parts: string[] = []
    for (const key of Object.keys(query).sort()) {
      const v = query[key]
      const name = Array.isArray(v) && !key.endsWith('[]') ? `${key}[]` : key
      for (const item of Array.isArray(v) ? v : [v]) {
        parts.push(`${encodeURIComponent(name).replace(/%5B%5D$/, '[]')}=${encodeURIComponent(item)}`)
      }
    }
    return parts.join('&')
  }

  async function request<T>(url: string, lang?: Lang): Promise<T | null> {
    const headers: Record<string, string> = { [APP_KEY_HEADER]: opts.appKey }
    if (lang) headers['Accept-Language'] = lang
    for (let attempt = 0; ; attempt++) {
      const res = await fetchImpl(url, { headers })
      if (res.status === 204) return null
      if (res.status === 429) {
        // Body is plain text; never parse it as JSON.
        if (attempt === 1) throw new RateLimitError()
        const raw = Number(res.headers.get('Retry-After'))
        const secs = res.headers.get('Retry-After') !== null && Number.isFinite(raw) && raw >= 0
          ? raw
          : DEFAULT_RETRY_AFTER_S
        await sleep(secs * 1000)
        continue
      }
      if (!res.ok) throw new ApiError(res.status)
      return (await res.json()) as T
    }
  }

  return {
    get<T>(path: string, o: { lang?: Lang; query?: Record<string, string | string[]> } = {}) {
      const qs = queryString(o.query)
      const url = `${base}${path}${qs ? `?${qs}` : ''}`
      const key = `${o.lang ?? ''}|${path}|${qs}`
      const hit = cache.get(key)
      if (hit) return hit as Promise<T | null>
      const p = request<T>(url, o.lang)
      cache.set(key, p)
      p.catch(() => {
        if (cache.get(key) === p) cache.delete(key)
      })
      return p
    },
  }
}
