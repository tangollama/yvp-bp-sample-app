import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import type { ParsedRef, Video } from '../../api/types'
import { getPassage } from '../../api/bibles'
import { clampForFetch, formatRef, parseRef, toUsfm } from '../../api/usfm'
import { buildFeed, type FeedItem } from '../feedOrder'
import { formatRuntime, readPath } from '../format'
import ErrorState from '../components/ErrorState'
import HlsVideo from '../components/HlsVideo'
import NoLicense from '../components/NoLicense'
import PlayerSheet from '../components/PlayerSheet'
import { useLang } from '../state/LangContext'
import './feed.css'

/** Verse text per `${bibleId}:${usfm}`; 'loading' while in flight. */
type VerseEntry = { text: string } | { error: true } | 'loading'

interface Slot {
  item: FeedItem
  /** The ref the card teaches: the matched tag, else the video's first passage. */
  ref?: ParsedRef
  usfm?: string
  pass: 0 | 1
}

export default function FeedPage() {
  const { ref = '' } = useParams()
  const { lang } = useLang()
  const parsed = parseRef(ref)
  if (!parsed) return <Navigate to="/feed/GEN.1" replace />
  // Fresh scroll position and play state for every seed / language.
  return <Feed key={`${lang}:${ref}`} seed={parsed} />
}

const SETTLE_MS = 150

const chapterPath = (r: ParsedRef) => `/read/${r.book}.${r.chapterStart ?? 1}`

function Feed({ seed }: { seed: ParsedRef }) {
  const { client, bibleId, catalog, error, reload, bookName, bible } = useLang()
  const [active, setActive] = useState(0)
  // `active` follows the scroll; `settled` trails it by SETTLE_MS so cards passed during a
  // fling or a jump never mount video or fetch verse text.
  const [settled, setSettled] = useState(0)
  const [muted, setMuted] = useState(true)
  const [playing, setPlaying] = useState<Video | null>(null)
  const [verses, setVerses] = useState<Record<string, VerseEntry>>({})
  const scroller = useRef<HTMLDivElement>(null)

  const seedLabel = `${bookName(seed.book)} ${seed.chapterStart ?? 1}`
  // `seed` is re-parsed on every parent render; key the memo on its USFM string.
  const seedKey = toUsfm(seed)
  const items = useMemo(() => (catalog ? buildFeed(catalog, seed) : []), [catalog, seedKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // Play through the list, then repeat it once after a "starting over" divider.
  const slots = useMemo<Slot[]>(() => {
    const one = items.map((item) => {
      const ref = item.matched ?? item.video.passages[0]
      return { item, ref, usfm: ref ? clampForFetch(ref) : undefined }
    })
    return [...one.map((s) => ({ ...s, pass: 0 as const })), ...one.map((s) => ({ ...s, pass: 1 as const }))]
  }, [items])
  const total = slots.length + 1 // + end card

  // Lock the page behind the immersive overlay.
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  // The card at least 60% visible is the active one.
  useEffect(() => {
    const root = scroller.current
    if (!root || slots.length === 0 || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.feedIndex))
        }
      },
      { root, threshold: 0.6 },
    )
    root.querySelectorAll('[data-feed-index]').forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [slots])

  // Verse text for the visible card and the next one only.
  useEffect(() => {
    if (settled === active) return
    const t = setTimeout(() => setSettled(active), SETTLE_MS)
    return () => clearTimeout(t)
  }, [active, settled])

  const requested = useRef(new Set<string>())
  useEffect(() => {
    for (const i of [settled, settled + 1]) {
      const usfm = slots[i]?.usfm
      if (!usfm) continue
      const key = `${bibleId}:${usfm}`
      if (requested.current.has(key)) continue
      requested.current.add(key)
      setVerses((v) => ({ ...v, [key]: 'loading' }))
      getPassage(client, bibleId, usfm).then(
        (p) => {
          const text = (p.text ?? '').trim()
          if (!text) requested.current.delete(key)
          setVerses((v) => ({ ...v, [key]: text ? { text } : { error: true } }))
        },
        () => {
          // Forget the failure so revisiting the card retries.
          requested.current.delete(key)
          setVerses((v) => ({ ...v, [key]: { error: true } }))
        },
      )
    }
  }, [settled, slots, client, bibleId])

  const activeRef = useRef(active)
  activeRef.current = active
  const scrollToIndex = useCallback((i: number) => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-feed-index="${i}"]`)
    if (!el) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    // Jumps of more than one card are instant, so the cards in between never become active.
    const far = Math.abs(i - activeRef.current) > 1
    el.scrollIntoView({ behavior: reduce || far ? 'auto' : 'smooth', block: 'start' })
  }, [])

  // Arrow keys and PageUp/PageDown move one card.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (playing || e.altKey || e.ctrlKey || e.metaKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      const step = e.key === 'ArrowDown' || e.key === 'PageDown' ? 1 : e.key === 'ArrowUp' || e.key === 'PageUp' ? -1 : 0
      if (!step) return
      e.preventDefault()
      scrollToIndex(Math.max(0, Math.min(total - 1, active + step)))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, total, playing, scrollToIndex])

  if (error) return <ErrorState error={error} onRetry={reload} />
  if (catalog && items.length === 0) {
    return (
      <div className="state">
        <h2 className="state__title">No videos to show yet</h2>
        {/* buildFeed only returns [] for an empty catalog: the key lacks the video license. */}
        <div className="state__detail">
          <NoLicense />
        </div>
        <Link className="btn btn--primary" to={chapterPath(seed)}>
          Back to {seedLabel}
        </Link>
      </div>
    )
  }

  const attribution = bible ? bible.attribution || `${bible.abbreviation} · text provided by YouVersion` : ''

  return (
    <div className="feed">
      <header className="feed__bar">
        <Link className="feed__back" to={chapterPath(seed)} aria-label={`Back to reading ${seedLabel}`}>
          <span aria-hidden="true">←</span> Read {seedLabel}
        </Link>
        {bible && <span className="feed__version">{bible.abbreviation}</span>}
      </header>

      {!catalog ? (
        <div className="feed__loading" role="status">
          Loading videos for {seedLabel}…
        </div>
      ) : (
        <div ref={scroller} className="feed__scroller" role="feed" aria-label={`Videos related to ${seedLabel}`}>
          {slots.map((slot, i) => {
            const entry = slot.usfm ? verses[`${bibleId}:${slot.usfm}`] : undefined
            return (
              <FeedCard
                key={`${slot.pass}:${slot.item.video.key}`}
                index={i}
                setSize={slots.length}
                slot={slot}
                near={Math.abs(i - settled) <= 1}
                isPlaying={i === settled && i === active && !playing}
                muted={muted}
                onToggleMute={() => setMuted((m) => !m)}
                onAutoplayBlocked={() => setMuted(true)}
                onWatch={() => setPlaying(slot.item.video)}
                verse={bible ? entry : undefined}
                attribution={attribution}
                bookName={bookName}
                fallbackRef={seed}
                restart={slot.pass === 1 && i === items.length}
                hint={i === 0}
              />
            )
          })}
          <section className="feed-end" data-feed-index={slots.length} aria-label="End of feed">
            <p className="feed-end__title">That’s every video for {seedLabel}.</p>
            <div className="feed-card__actions">
              <Link className="btn feed-btn feed-btn--primary" to={chapterPath(seed)}>
                Read {seedLabel}
              </Link>
              <button type="button" className="btn feed-btn feed-btn--secondary" onClick={() => scrollToIndex(0)}>
                Back to top
              </button>
            </div>
          </section>
        </div>
      )}

      <PlayerSheet video={playing} onClose={() => setPlaying(null)} />
    </div>
  )
}

interface CardProps {
  index: number
  setSize: number
  slot: Slot
  near: boolean
  isPlaying: boolean
  muted: boolean
  onToggleMute(): void
  onAutoplayBlocked(): void
  onWatch(): void
  verse: VerseEntry | undefined
  attribution: string
  bookName(id: string): string
  fallbackRef: ParsedRef
  restart: boolean
  hint: boolean
}

function FeedCard({
  index,
  setSize,
  slot,
  near,
  isPlaying,
  muted,
  onToggleMute,
  onAutoplayBlocked,
  onWatch,
  verse,
  attribution,
  bookName,
  fallbackRef,
  restart,
  hint,
}: CardProps) {
  const { video } = slot.item
  const videoEl = useRef<HTMLVideoElement | null>(null)
  const src = video.preview || video.hls
  const runtime = formatRuntime(video.runtime)
  const readRef = slot.ref ?? fallbackRef
  const readLabel = `${bookName(readRef.book)} ${readRef.chapterStart ?? 1}`
  const titleId = `feed-title-${index}`
  const blockedRef = useRef(onAutoplayBlocked)
  blockedRef.current = onAutoplayBlocked

  useEffect(() => {
    const v = videoEl.current
    if (!v) return
    if (isPlaying) {
      v.play()?.catch((e: unknown) => {
        // Unmuted autoplay can be refused; fall back to muted playback.
        if (e instanceof DOMException && e.name === 'NotAllowedError' && !v.muted) {
          blockedRef.current()
          v.muted = true
          v.play()?.catch(() => {})
        }
      })
    } else {
      v.pause()
    }
  }, [isPlaying, near, src])

  function onMediaClick(e: MouseEvent<HTMLDivElement>) {
    const t = e.target as HTMLElement
    if (t.tagName === 'VIDEO' || t.tagName === 'IMG') onToggleMute()
  }

  return (
    <article
      className="feed-card"
      data-feed-index={index}
      data-usfm={slot.usfm}
      aria-posinset={index + 1}
      aria-setsize={setSize}
      aria-labelledby={titleId}
    >
      <div className="feed-card__media" onClick={onMediaClick}>
        {near ? (
          <HlsVideo
            key={src}
            src={src}
            poster={video.thumbnail}
            muted={muted}
            autoPlay={isPlaying}
            loop
            videoRef={videoEl}
            className="feed-card__video"
          />
        ) : (
          video.thumbnail && <img className="feed-card__video" src={video.thumbnail} alt="" loading="lazy" />
        )}
        <button
          type="button"
          className="feed-card__mute"
          onClick={onToggleMute}
          aria-pressed={!muted}
          aria-label={muted ? 'Unmute preview' : 'Mute preview'}
        >
          {muted ? '🔇 tap to unmute' : '🔊 tap to mute'}
        </button>
      </div>

      <div className="feed-card__meta">
        {restart && (
          <p className="feed-card__restart">
            <span aria-hidden="true">↻</span> You’ve seen these, starting over
          </p>
        )}
        <p className="feed-card__tags">
          {slot.ref && <span className="feed-card__chip">{formatRef(slot.ref, bookName)}</span>}
          {runtime && <span className="feed-card__runtime">{slot.ref ? `· ${runtime}` : runtime}</span>}
        </p>
        <h2 id={titleId} className="feed-card__title">
          {video.title}
        </h2>
        {slot.usfm && verse !== undefined && (
          <div className="feed-card__scripture">
            {verse === 'loading' ? (
              <p className="feed-card__verse feed-card__verse--loading" aria-hidden="true">
                &nbsp;
              </p>
            ) : 'text' in verse ? (
              <p className="feed-card__verse">{verse.text}</p>
            ) : (
              <p className="feed-card__verse-error">Verse text unavailable</p>
            )}
            {verse !== 'loading' && 'text' in verse && (
              <p className="feed-card__attribution">
                {attribution}
              </p>
            )}
          </div>
        )}
        <div className="feed-card__actions">
          <button type="button" className="btn feed-btn feed-btn--primary" onClick={onWatch}>
            <span aria-hidden="true">▶</span> Watch full
          </button>
          <Link className="btn feed-btn feed-btn--secondary" to={readPath(readRef)}>
            Read {readLabel}
          </Link>
        </div>
      </div>
      {hint && (
        <p className="feed-card__hint" aria-hidden="true">
          swipe up ↑
        </p>
      )}
    </article>
  )
}
