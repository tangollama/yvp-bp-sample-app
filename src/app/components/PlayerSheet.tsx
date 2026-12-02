import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import type { Video } from '../../api/types'
import { formatRef, toUsfm } from '../../api/usfm'
import { formatRuntime, mergePassages } from '../format'
import { useLang } from '../state/LangContext'
import HlsVideo from './HlsVideo'

const MAX_CHIPS = 8
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), video[controls], [tabindex]:not([tabindex="-1"])'

/** Keep Tab / Shift+Tab inside `container` (the dialog is aria-modal). */
function trapTab(e: KeyboardEvent, container: HTMLElement | null) {
  if (e.key !== 'Tab' || !container) return
  const items = [...container.querySelectorAll<HTMLElement>(FOCUSABLE)]
  if (items.length === 0) return
  const first = items[0]
  const last = items[items.length - 1]
  const active = document.activeElement
  if (!container.contains(active)) {
    e.preventDefault()
    ;(e.shiftKey ? last : first).focus()
  } else if (e.shiftKey && active === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && active === last) {
    e.preventDefault()
    first.focus()
  }
}

/** Bottom sheet on mobile, centered modal at >= 900px. Renders nothing when `video` is null. */
export default function PlayerSheet({ video, onClose }: { video: Video | null; onClose(): void }) {
  const { bookName } = useLang()
  const closeBtn = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const [showAll, setShowAll] = useState(false)
  // Keep the latest onClose without re-running the open/close effect when callers pass an inline function.
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const open = video !== null

  useEffect(() => setShowAll(false), [video?.key])

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current()
      else trapTab(e, dialog.current)
    }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeBtn.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      previous?.focus?.()
    }
  }, [open])

  if (!video) return null

  const chips = mergePassages(video.passages)
  const visible = showAll ? chips : chips.slice(0, MAX_CHIPS)
  const runtime = formatRuntime(video.runtime)

  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        ref={dialog}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet__grip" aria-hidden="true" />
        <button ref={closeBtn} type="button" className="sheet__close" onClick={onClose} aria-label="Close player">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
        <div className="sheet__player">
          <HlsVideo key={video.key} src={video.hls} poster={video.thumbnail} autoPlay controls />
        </div>
        <div className="sheet__body">
          <h2 id="sheet-title" className="sheet__title">
            {video.title}
          </h2>
          {runtime && <p className="sheet__meta">{runtime}</p>}
          {video.description && <p className="sheet__desc">{video.description}</p>}
          {chips.length > 0 && (
            <ul className="chips" aria-label="Passages in this video">
              {visible.map((p) => {
                const usfm = toUsfm(p)
                return (
                  <li key={usfm}>
                    <Link className="chip chip--link" to={`/read/${usfm}`} onClick={onClose}>
                      {formatRef(p, bookName)}
                    </Link>
                  </li>
                )
              })}
              {chips.length > MAX_CHIPS && !showAll && (
                <li>
                  <button type="button" className="chip chip--more" onClick={() => setShowAll(true)}>
                    +{chips.length - MAX_CHIPS} more
                  </button>
                </li>
              )}
            </ul>
          )}
          {video.shareUrl && (
            <a className="btn btn--ghost sheet__share" href={video.shareUrl} target="_blank" rel="noopener noreferrer">
              View on Bible.com
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path
                  d="M14 5h5v5M19 5l-8 8M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </a>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
