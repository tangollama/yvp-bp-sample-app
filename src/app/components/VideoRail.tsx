import { Link } from 'react-router-dom'
import type { Video } from '../../api/types'
import type { relatedVideos } from '../../api/match'
import { parseRef } from '../../api/usfm'
import { useLang } from '../state/LangContext'
import NoLicense from './NoLicense'
import VideoCard from './VideoCard'

/**
 * Videos related to `seed` (a USFM ref). Horizontal strip below 900px,
 * sticky right column at 900px and up. The page owns the PlayerSheet.
 */
export default function VideoRail({
  items,
  seed,
  onPlay,
}: {
  items: ReturnType<typeof relatedVideos>
  seed: string
  onPlay(v: Video): void
}) {
  const { bookName, catalog } = useLang()
  const unlicensed = catalog !== null && catalog.length === 0
  const book = parseRef(seed)?.book
  const searchFor = book ? bookName(book) : seed

  return (
    <aside className="rail" aria-labelledby="rail-title">
      <div className="rail__head">
        <h2 id="rail-title" className="rail__title">
          Videos for this passage
          {items.length > 0 && <span className="rail__count">{items.length}</span>}
        </h2>
        {items.length > 0 && (
          <Link className="rail__feed" to={`/feed/${seed}`}>
            Swipe through these
            <span aria-hidden="true"> →</span>
          </Link>
        )}
      </div>
      {items.length > 0 ? (
        <ul className="rail__list">
          {items.map(({ video, matched }) => (
            <li key={video.key}>
              <VideoCard video={video} matched={matched} onPlay={onPlay} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="rail__empty">
          {unlicensed ? (
            <NoLicense />
          ) : (
            <>
              <p>No videos are tagged to this passage yet.</p>
              <Link className="btn btn--ghost" to={`/search?q=${encodeURIComponent(searchFor)}`}>
                Search videos about {searchFor}
              </Link>
            </>
          )}
        </div>
      )}
    </aside>
  )
}
