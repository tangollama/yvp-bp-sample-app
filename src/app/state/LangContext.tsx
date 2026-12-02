import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Lang, Video } from '../../api/types'
import { createClient, type Client } from '../../api/http'
import { loadCatalog } from '../../api/catalog'
import { getBible, loadBookNames } from '../../api/bibles'
import { BOOKS } from '../../api/books'
import { BIBLE_BY_LANG, LANGS } from '../../api/config'
import { safeGet, safeSet } from '../../api/storage'

const LANG_KEY = 'bpv:lang'
const FOREVER = Number.POSITIVE_INFINITY
const ENGLISH_NAMES: Record<string, string> = Object.fromEntries(BOOKS.map((b) => [b.id, b.name]))

export interface LangState {
  lang: Lang
  setLang: (lang: Lang) => void
  bibleId: number
  client: Client
  catalog: Video[] | null
  error: Error | null
  bookName: (id: string) => string
  bible: { abbreviation: string; attribution: string } | null
  /** Retry loading the catalog and Bible after an error. */
  reload: () => void
}

const LangContext = createContext<LangState | null>(null)

function initialLang(): Lang {
  const saved = safeGet<string>(LANG_KEY, FOREVER)
  return LANGS.includes(saved as Lang) ? (saved as Lang) : 'en'
}

export function LangProvider({ appKey, children }: { appKey: string; children: ReactNode }) {
  const client = useMemo(() => createClient({ appKey }), [appKey])
  const [lang, setLangState] = useState<Lang>(initialLang)
  const [attempt, setAttempt] = useState(0)
  const [catalog, setCatalog] = useState<Video[] | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [bible, setBible] = useState<LangState['bible']>(null)
  const [bookNames, setBookNames] = useState<Record<string, string>>({})
  const bibleId = BIBLE_BY_LANG[lang]

  const setLang = useCallback((next: Lang) => {
    safeSet(LANG_KEY, next)
    setLangState(next)
  }, [])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  useEffect(() => {
    let live = true
    setCatalog(null)
    setError(null)
    setBible(null)
    setBookNames({})
    const fail = (e: unknown) => {
      if (live) setError(e instanceof Error ? e : new Error(String(e)))
    }
    loadCatalog(client, lang).then((v) => live && setCatalog(v), fail)
    getBible(client, bibleId).then(
      (b) => live && setBible({ abbreviation: b.abbreviation, attribution: b.attribution }),
      fail,
    )
    // Localized book names are a nicety: fall back to English names on failure.
    loadBookNames(client, bibleId).then(
      (names) => live && setBookNames(names),
      () => {},
    )
    return () => {
      live = false
    }
  }, [client, lang, bibleId, attempt])

  const bookName = useCallback((id: string) => bookNames[id] ?? ENGLISH_NAMES[id] ?? id, [bookNames])

  const value = useMemo<LangState>(
    () => ({ lang, setLang, bibleId, client, catalog, error, bookName, bible, reload }),
    [lang, setLang, bibleId, client, catalog, error, bookName, bible, reload],
  )

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>
}

export function useLang(): LangState {
  const ctx = useContext(LangContext)
  if (!ctx) throw new Error('useLang must be used inside <LangProvider>')
  return ctx
}
