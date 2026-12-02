// PLACEHOLDER: Task 8 replaces this page. It exists to exercise the shell,
// VideoRail, VideoCard and PlayerSheet during Task 7's browser check.
import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import type { Video } from '../../api/types'
import { relatedVideos } from '../../api/match'
import { formatRef, parseRef } from '../../api/usfm'
import ErrorState from '../components/ErrorState'
import PlayerSheet from '../components/PlayerSheet'
import VideoRail from '../components/VideoRail'
import { useLang } from '../state/LangContext'

export default function ReadPage() {
  const { ref = 'GEN.1' } = useParams()
  const { catalog, error, reload, bookName, bible } = useLang()
  const [playing, setPlaying] = useState<Video | null>(null)
  const parsed = parseRef(ref)
  const items = useMemo(() => {
    const target = parseRef(ref)
    return catalog && target ? relatedVideos(catalog, target) : []
  }, [catalog, ref])

  if (error) return <ErrorState error={error} onRetry={reload} />

  return (
    <div className="read-layout">
      <article className="passage">
        <p className="eyebrow">Reader · placeholder</p>
        <h1 className="passage__heading">{parsed ? formatRef(parsed, bookName) : ref}</h1>
        <p className="scripture">
          In the beginning God created the heavens and the earth. The chapter text arrives in the next task;
          this paragraph previews the Scripture typeface.
        </p>
        {bible?.attribution && <p className="attribution">{bible.attribution}</p>}
        {/* TEMPORARY (Task 7 check): remove once ReadPage is implemented. */}
        <button type="button" className="btn btn--primary" disabled={!catalog?.length} onClick={() => setPlaying(catalog![0])}>
          {catalog ? `Play first video (${catalog.length} in catalog)` : 'Loading catalog…'}
        </button>
      </article>
      {catalog ? <VideoRail items={items} seed={ref} /> : <div className="rail rail--loading" aria-busy="true" />}
      <PlayerSheet video={playing} onClose={() => setPlaying(null)} />
    </div>
  )
}
