import { useCallback, useEffect, useRef, useState, type Ref } from 'react'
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
  /** Called when the stream cannot be played (load failure or fatal error). */
  onError?: (reason: string) => void
}

const isMp4 = (src: string) => /\.mp4(?:[?#]|$)/i.test(src)

/** Cheap pre-import check: hls.js needs Media Source Extensions (ManagedMediaSource on newer iOS). */
const hasMse = () => typeof window !== 'undefined' && ('MediaSource' in window || 'ManagedMediaSource' in window)

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value)
  else if (ref) (ref as { current: T | null }).current = value
}

/**
 * Plays an HLS stream (or an .mp4 directly). Prefers hls.js whenever MSE is
 * available, because current Chrome answers "maybe" to canPlayType for HLS
 * yet fails to decode it natively. Native HLS is used only without MSE
 * (older iOS Safari). The hls.js instance is destroyed on unmount and
 * whenever `src` changes. Failures show a visible retry overlay.
 */
export default function HlsVideo({
  src,
  poster,
  muted,
  autoPlay,
  loop,
  controls,
  videoRef,
  className,
  onError,
}: HlsVideoProps) {
  const el = useRef<HTMLVideoElement | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const usingHls = useRef(false)
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError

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
    usingHls.current = false
    setFailed(false)

    const fail = (reason: string) => {
      if (cancelled) return
      hls?.destroy()
      hls = null
      setFailed(true)
      onErrorRef.current?.(reason)
    }
    const canNative = () => video.canPlayType('application/vnd.apple.mpegurl') !== ''

    if (isMp4(src)) {
      video.src = src
    } else if (hasMse()) {
      import('hls.js')
        .then(({ default: HlsCtor }) => {
          if (cancelled) return
          if (!HlsCtor.isSupported()) {
            if (canNative()) video.src = src
            else fail('HLS is not supported in this browser')
            return
          }
          const instance = new HlsCtor()
          hls = instance
          usingHls.current = true
          instance.on(HlsCtor.Events.ERROR, (_event, data) => {
            if (data.fatal) fail(`HLS error: ${data.details}`)
          })
          instance.loadSource(src)
          instance.attachMedia(video)
        })
        .catch(() => fail('Could not load the video player'))
    } else if (canNative()) {
      video.src = src
    } else {
      fail('HLS is not supported in this browser')
    }

    return () => {
      cancelled = true
      hls?.destroy()
      hls = null
      video.removeAttribute('src')
      video.load()
    }
  }, [src, attempt])

  // React does not reliably reflect `muted` as an attribute; keep the property in sync.
  useEffect(() => {
    if (el.current) el.current.muted = !!muted
  }, [muted])

  function onMediaError() {
    // Native/mp4 playback failures only; hls.js recovers or reports through its own ERROR event.
    if (!usingHls.current && el.current?.getAttribute('src')) {
      setFailed(true)
      onErrorRef.current?.('The video could not be played')
    }
  }

  return (
    <div className="hls-video">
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
        onError={onMediaError}
      />
      {failed && (
        <div className="hls-video__error" role="alert">
          <p>Video unavailable — try again</p>
          <button type="button" className="btn btn--primary" onClick={() => setAttempt((n) => n + 1)}>
            Retry
          </button>
        </div>
      )}
    </div>
  )
}
