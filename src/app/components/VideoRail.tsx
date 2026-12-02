import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Video } from '../../api/types'
import type { relatedVideos } from '../../api/match'
import { parseRef } from '../../api/usfm'
import { useLang } from '../state/LangContext'
import PlayerSheet from './PlayerSheet'
import VideoCard from './VideoCard'

/**
 * Videos related to `seed` (a USFM ref). Horizontal strip below 900px,
 * sticky right column at 900px and up. Owns its PlayerSheet.
 */
export default function VideoRail({ items, seed }: { items: ReturnType<typeof relatedVideos>; seed: string }) {
  const { bookName } = useLang()
  const [playing, setPlaying] = useState<Video | null>(null)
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
              <VideoCard video={video} matched={matched} onPlay={setPlaying} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="rail__empty">
          <p>No videos are tagged to this passage yet.</p>
          <Link className="btn btn--ghost" to={`/search?q=${encodeURIComponent(searchFor)}`}>
            Search videos about {searchFor}
          </Link>
        </div>
      )}
      <PlayerSheet video={playing} onClose={() => setPlaying(null)} />
    </aside>
  )
}
