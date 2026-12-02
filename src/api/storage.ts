interface Envelope {
  t: number
  v: unknown
}

function defaultStore(): Storage | undefined {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

/** Read a value written by safeSet if it is younger than ttlMs. Never throws. */
export function safeGet<T>(key: string, ttlMs: number, store: Storage | undefined = defaultStore()): T | null {
  try {
    const raw = store?.getItem(key)
    if (!raw) return null
    const env = JSON.parse(raw) as Envelope
    if (!env || typeof env.t !== 'number' || Date.now() - env.t > ttlMs) return null
    return env.v as T
  } catch {
    return null
  }
}

/** Write a value with a timestamp. Never throws (quota, private mode, etc). */
export function safeSet(key: string, value: unknown, store: Storage | undefined = defaultStore()): void {
  try {
    store?.setItem(key, JSON.stringify({ t: Date.now(), v: value } satisfies Envelope))
  } catch {
    /* ignore */
  }
}
