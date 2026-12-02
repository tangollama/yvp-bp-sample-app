import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import type { Video } from '../../api/types'
import { BOOKS } from '../../api/books'
import { getChapterHtml } from '../../api/bibles'
import { relatedVideos } from '../../api/match'
import { parseRef } from '../../api/usfm'
import { adjacentChapter, chapterOf, clampChapter, highlightVerses, pickRailItems, sanitizeHtml } from '../chapter'
import ErrorState from '../components/ErrorState'
import PlayerSheet from '../components/PlayerSheet'
import VideoRail from '../components/VideoRail'
import { useLang } from '../state/LangContext'

type Loaded = { key: string; html: string } | { key: string; error: Error }

export default function ReadPage() {
  const { ref = '' } = useParams()
  const parsed = parseRef(ref)
  if (!parsed) return <Navigate to="/read/GEN.1" replace />
  // Out-of-range chapter (e.g. GEN.99): go to the book's last chapter instead of a 404.
  const { book, chapter } = chapterOf(parsed)
  const clamped = clampChapter(book, chapter)
  if (clamped !== chapter) return <Navigate to={`/read/${book}.${clamped}`} replace />
  return <Reader ref_={ref} parsed={parsed} />
}

function Reader({ ref_, parsed }: { ref_: string; parsed: NonNullable<ReturnType<typeof parseRef>> }) {
  const { client, bibleId, catalog, error, reload, bookName, bible } = useLang()
  const navigate = useNavigate()
  const [playing, setPlaying] = useState<Video | null>(null)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const body = useRef<HTMLDivElement>(null)

  const cur = chapterOf(parsed)
  const maxChapter = BOOKS.find((b) => b.id === cur.book)?.chapters ?? 1
  const chapterUsfm = `${cur.book}.${cur.chapter}`
  const fetchKey = `${bibleId}:${chapterUsfm}`
  const [fetchTry, setFetchTry] = useState(0)

  useEffect(() => {
    let live = true
    getChapterHtml(client, bibleId, chapterUsfm).then(
      (html) => live && setLoaded({ key: fetchKey, html: sanitizeHtml(html) }),
      (e) => live && setLoaded({ key: fetchKey, error: e instanceof Error ? e : new Error(String(e)) }),
    )
    return () => {
      live = false
    }
  }, [client, bibleId, chapterUsfm, fetchKey, fetchTry])

  const current = loaded && loaded.key === fetchKey ? loaded : null
  const html = current && 'html' in current && bible ? current.html : null
  const chapterError = current && 'error' in current ? current.error : null
  const attribution = bible ? bible.attribution || `${bible.abbreviation} · text provided by YouVersion` : ''

  // Scroll to the verse, or to the top when the chapter changes.
  const verse = parsed.verseStart
  useLayoutEffect(() => {
    if (!html || !body.current) return
    body.current.querySelectorAll('.yv-hit').forEach((el) => el.classList.remove('yv-hit'))
    // highlightVerses caps the range at the chapter's last verse marker.
    const marker = verse !== undefined ? highlightVerses(body.current, verse, parsed.verseEnd ?? verse) : null
    if (marker) {
      const target = (marker.nextElementSibling as HTMLElement | null) ?? marker
      target.scrollIntoView({ block: 'center' })
    } else {
      window.scrollTo(0, 0)
    }
  }, [html, verse, parsed.verseEnd])

  const items = useMemo(() => (catalog ? pickRailItems(relatedVideos(catalog, parsed)) : []), [catalog, ref_]) // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <ErrorState error={error} onRetry={reload} />

  const go = (c: { book: string; chapter: number } | null) => c && navigate(`/read/${c.book}.${c.chapter}`)
  const prev = adjacentChapter(cur, -1)
  const next = adjacentChapter(cur, 1)

  return (
    <div className="read-layout">
      {/* DOM order head -> rail -> passage: the strip sits under the heading on mobile;
          at >= 900px grid areas put the rail in a sticky right column. */}
      <header className="passage-head">
        <div className="reader-nav">
          <button
            type="button"
            className="btn btn--ghost reader-nav__step"
            disabled={!prev}
            onClick={() => go(prev)}
            aria-label="Previous chapter"
          >
            <span aria-hidden="true">←</span>
          </button>
          <label className="visually-hidden" htmlFor="book-select">
            Book
          </label>
          <select
            id="book-select"
            className="reader-nav__select reader-nav__book"
            value={cur.book}
            onChange={(e) => navigate(`/read/${e.target.value}.1`)}
          >
            {BOOKS.map((b) => (
              <option key={b.id} value={b.id}>
                {bookName(b.id)}
              </option>
            ))}
            {!BOOKS.some((b) => b.id === cur.book) && <option value={cur.book}>{bookName(cur.book)}</option>}
          </select>
          <label className="visually-hidden" htmlFor="chapter-select">
            Chapter
          </label>
          <select
            id="chapter-select"
            className="reader-nav__select reader-nav__chapter"
            value={cur.chapter}
            onChange={(e) => navigate(`/read/${cur.book}.${e.target.value}`)}
          >
            {Array.from({ length: maxChapter }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn--ghost reader-nav__step"
            disabled={!next}
            onClick={() => go(next)}
            aria-label="Next chapter"
          >
            <span aria-hidden="true">→</span>
          </button>
        </div>

        <h1 className="passage__heading">
          {bookName(cur.book)} {cur.chapter}
        </h1>
      </header>
      {catalog ? (
        <VideoRail items={items} seed={ref_} onPlay={setPlaying} />
      ) : (
        <div className="rail rail--loading" aria-busy="true" />
      )}
      <article className="passage" aria-label={`${bookName(cur.book)} ${cur.chapter}`}>
        {chapterError ? (
          <ErrorState error={chapterError} onRetry={() => (setLoaded(null), setFetchTry((n) => n + 1))} />
        ) : html === null ? (
          <div className="chapter-skeleton" aria-busy="true" aria-label="Loading chapter">
            {[92, 100, 84, 96, 70, 100, 88, 60].map((w, i) => (
              <span key={i} style={{ width: `${w}%` }} />
            ))}
          </div>
        ) : (
          <>
            <div
              ref={body}
              className="scripture chapter"
              // Trusted publisher HTML from the API, sanitized defensively in sanitizeHtml().
              dangerouslySetInnerHTML={{ __html: html }}
            />
            <p className="attribution">{attribution}</p>
          </>
        )}

        {html !== null && (
          <div className="reader-pager">
            <button type="button" className="btn btn--ghost" disabled={!prev} onClick={() => go(prev)}>
              <span aria-hidden="true">← </span>
              {prev ? `${bookName(prev.book)} ${prev.chapter}` : 'Previous'}
            </button>
            <button type="button" className="btn btn--ghost" disabled={!next} onClick={() => go(next)}>
              {next ? `${bookName(next.book)} ${next.chapter}` : 'Next'}
              <span aria-hidden="true"> →</span>
            </button>
          </div>
        )}
      </article>
      <PlayerSheet video={playing} onClose={() => setPlaying(null)} />
    </div>
  )
}
