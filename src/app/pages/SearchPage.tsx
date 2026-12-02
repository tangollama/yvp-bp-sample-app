import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import type { Video } from '../../api/types'
import { RateLimitError } from '../../api/http'
import { getPassage } from '../../api/bibles'
import { searchAll } from '../../api/search'
import { formatRef, parseRef, toUsfm } from '../../api/usfm'
import ErrorState from '../components/ErrorState'
import PlayerSheet from '../components/PlayerSheet'
import VideoCard from '../components/VideoCard'
import { readPath } from '../format'
import { useLang } from '../state/LangContext'

type Result = Awaited<ReturnType<typeof searchAll>>
type State =
  | { key: string; status: 'ok'; result: Result }
  | { key: string; status: 'error'; error: Error }

export default function SearchPage() {
  const [params] = useSearchParams()
  const q = (params.get('q') ?? '').trim()
  const { client, catalog, lang, bibleId, error: ctxError, reload, bible } = useLang()
  const [state, setState] = useState<State | null>(null)
  const [playing, setPlaying] = useState<Video | null>(null)
  const [attempt, setAttempt] = useState(0)
  const key = `${lang}:${bibleId}:${q}:${attempt}`

  useEffect(() => {
    if (!catalog || !q) return
    let live = true
    searchAll(client, catalog, q, lang, bibleId).then(
      (result) => live && setState({ key, status: 'ok', result }),
      (e) => live && setState({ key, status: 'error', error: e instanceof Error ? e : new Error(String(e)) }),
    )
    return () => {
      live = false
    }
  }, [client, catalog, q, lang, bibleId, key])

  if (ctxError) return <ErrorState error={ctxError} onRetry={reload} />
  if (!q) {
    return (
      <section className="search-page">
        <h1 className="search-page__title">Search</h1>
        <p className="search-empty">Type a passage like “John 3” or a topic like “forgiveness” in the box above.</p>
      </section>
    )
  }

  const current = state && state.key === key ? state : null
  if (current?.status === 'ok' && current.result.ref) {
    return <Navigate to={`/read/${toUsfm(current.result.ref)}`} replace />
  }
  if (current?.status === 'error') {
    return <ErrorState error={current.error} onRetry={() => (setState(null), setAttempt((n) => n + 1))} />
  }

  const result = current?.status === 'ok' ? current.result : null

  return (
    <section className="search-page">
      <p className="eyebrow">Search</p>
      <h1 className="search-page__title">“{q}”</h1>
      {!result ? (
        <div className="search-loading" aria-busy="true" aria-label="Searching">
          <div className="grid-videos">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton-card" />
            ))}
          </div>
        </div>
      ) : result.videos.length === 0 && result.verses.length === 0 ? (
        <p className="search-empty">No results for “{q}”</p>
      ) : (
        <>
          {result.videos.length > 0 && (
            <div className="search-section">
              <h2 className="search-section__title">
                Videos <span className="rail__count">{result.videos.length}</span>
              </h2>
              <ul className="grid-videos">
                {result.videos.map((v) => (
                  <li key={v.key}>
                    <VideoCard video={v} onPlay={setPlaying} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.verses.length > 0 && (
            <div className="search-section">
              <h2 className="search-section__title">
                Verses <span className="rail__count">{result.verses.length}</span>
              </h2>
              <ul className="verse-list">
                {result.verses.map((v) => (
                  <li key={v.usfm}>
                    <VerseRow usfm={v.usfm} />
                  </li>
                ))}
              </ul>
              {bible && (
                <p className="attribution">
                  {bible.attribution || `${bible.abbreviation} · text provided by YouVersion`}
                </p>
              )}
            </div>
          )}
        </>
      )}
      <PlayerSheet video={playing} onClose={() => setPlaying(null)} />
    </section>
  )
}

/** One verse result; fetches its text only once it scrolls into view. */
function VerseRow({ usfm }: { usfm: string }) {
  const { client, bibleId, bookName, bible } = useLang()
  const ref = parseRef(usfm)
  const el = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const [text, setText] = useState<string | null>(null)
  const [failure, setFailure] = useState<Error | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const node = el.current
    if (!node) return
    if (typeof IntersectionObserver === 'undefined') return setVisible(true)
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true)
          io.disconnect()
        }
      },
      { rootMargin: '200px' },
    )
    io.observe(node)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!visible || !bible) return
    let live = true
    setText(null)
    setFailure(null)
    getPassage(client, bibleId, usfm).then(
      (p) => live && setText(p.text),
      (e) => live && setFailure(e instanceof Error ? e : new Error(String(e))),
    )
    return () => {
      live = false
    }
  }, [visible, bible, client, bibleId, usfm, attempt])

  const label = ref ? formatRef(ref, bookName) : usfm
  const content = (
    <>
      <span className="verse-row__ref">{label}</span>
      {text !== null ? (
        <span className="verse-row__text scripture">{text}</span>
      ) : failure ? null : (
        <span className="verse-row__skeleton" aria-hidden="true" />
      )}
    </>
  )
  // The row holds the link and, on failure, a sibling retry button (never a button inside a link).
  return (
    <div ref={el} className="verse-row">
      {ref ? (
        <Link className="verse-row__link" to={readPath(ref)}>
          {content}
        </Link>
      ) : (
        <span className="verse-row__link">{content}</span>
      )}
      {text === null && failure && (
        <p className="verse-row__text verse-row__text--muted">
          {failure instanceof RateLimitError ? 'Busy' : 'Text unavailable'} —{' '}
          <button type="button" className="verse-row__retry" onClick={() => setAttempt((n) => n + 1)}>
            retry
          </button>
        </p>
      )}
    </div>
  )
}
