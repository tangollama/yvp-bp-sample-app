import type { ParsedRef, Video } from '../../api/types'
import { formatRef } from '../../api/usfm'
import { formatRuntime } from '../format'
import { useLang } from '../state/LangContext'

export default function VideoCard({ video, matched, onPlay }: { video: Video; matched?: ParsedRef; onPlay(v: Video): void }) {
  const { bookName } = useLang()
  const runtime = formatRuntime(video.runtime)
  return (
    <button type="button" className="vcard" onClick={() => onPlay(video)}>
      <span className="vcard__thumb">
        {video.thumbnail ? <img src={video.thumbnail} alt="" loading="lazy" decoding="async" /> : null}
        <span className="vcard__play" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18">
            <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
          </svg>
        </span>
        {runtime && <span className="vcard__runtime">{runtime}</span>}
      </span>
      <span className="vcard__body">
        {matched && <span className="chip">{formatRef(matched, bookName)}</span>}
        <span className="vcard__title">{video.title}</span>
      </span>
    </button>
  )
}
