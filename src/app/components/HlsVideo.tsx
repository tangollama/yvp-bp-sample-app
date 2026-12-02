import { useCallback, useEffect, useRef, type Ref } from 'react'
import type Hls from 'hls.js'

export interface HlsVideoProps {
  src: string
  poster?: string
  muted?: boolean
  autoPlay?: boolean
  loop?: boolean
  controls?: boolean
  videoRef?: Ref<HTMLVideoElement>
  className?: string
}

const isMp4 = (src: string) => /\.mp4(?:[?#]|$)/i.test(src)

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value)
  else if (ref) (ref as { current: T | null }).current = value
}

/**
 * Plays an HLS stream (or an .mp4 directly). Uses native HLS when the browser
 * supports it (Safari, iOS); otherwise loads hls.js on demand. The hls.js
 * instance is destroyed on unmount and whenever `src` changes.
 */
export default function HlsVideo({ src, poster, muted, autoPlay, loop, controls, videoRef, className }: HlsVideoProps) {
  const el = useRef<HTMLVideoElement | null>(null)

  const setRef = useCallback(
    (node: HTMLVideoElement | null) => {
      el.current = node
      assignRef(videoRef, node)
    },
    [videoRef],
  )

  useEffect(() => {
    const video = el.current
    if (!video || !src) return
    let hls: Hls | null = null
    let cancelled = false

    if (isMp4(src) || video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src
    } else {
      import('hls.js').then(({ default: HlsCtor }) => {
        if (cancelled) return
        if (!HlsCtor.isSupported()) {
          video.src = src
          return
        }
        hls = new HlsCtor()
        hls.loadSource(src)
        hls.attachMedia(video)
      })
    }

    return () => {
      cancelled = true
      hls?.destroy()
      hls = null
      video.removeAttribute('src')
      video.load()
    }
  }, [src])

  // React does not reliably reflect `muted` as an attribute; keep the property in sync.
  useEffect(() => {
    if (el.current) el.current.muted = !!muted
  }, [muted])

  return (
    <video
      ref={setRef}
      className={className}
      poster={poster || undefined}
      muted={muted}
      autoPlay={autoPlay}
      loop={loop}
      controls={controls}
      playsInline
      preload="metadata"
    />
  )
}
