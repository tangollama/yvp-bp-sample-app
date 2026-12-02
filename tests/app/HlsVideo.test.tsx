import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import HlsVideo from '../../src/app/components/HlsVideo'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

type Handler = (event: string, data: { fatal: boolean; details: string }) => void
interface Fake {
  loadSource: ReturnType<typeof vi.fn>
  attachMedia: ReturnType<typeof vi.fn>
  destroy: ReturnType<typeof vi.fn>
  handlers: Record<string, Handler>
}
const instances: Fake[] = []
const hlsState = { supported: true }
vi.mock('hls.js', () => {
  class FakeHls {
    static isSupported = () => hlsState.supported
    static Events = { ERROR: 'hlsError' }
    loadSource = vi.fn()
    attachMedia = vi.fn()
    destroy = vi.fn()
    handlers: Record<string, Handler> = {}
    on(event: string, h: Handler) {
      this.handlers[event] = h
    }
    constructor() {
      instances.push(this as unknown as Fake)
    }
  }
  return { default: FakeHls }
})

let container: HTMLDivElement
let root: Root
let canPlay = ''

beforeEach(() => {
  instances.length = 0
  hlsState.supported = true
  canPlay = ''
  vi.stubGlobal('MediaSource', class {}) // MSE available by default (desktop Chrome)
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockImplementation(() => canPlay as CanPlayTypeResult)
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
const video = () => container.querySelector('video')!
const noMse = () => {
  vi.unstubAllGlobals()
  delete (window as unknown as Record<string, unknown>).MediaSource
  delete (window as unknown as Record<string, unknown>).ManagedMediaSource
}

describe('HlsVideo', () => {
  it('sets an .mp4 src directly without hls.js', async () => {
    act(() => root.render(<HlsVideo src="https://cdn.example/clip.mp4?sig=1" muted />))
    await flush()
    expect(video().getAttribute('src')).toBe('https://cdn.example/clip.mp4?sig=1')
    expect(instances).toHaveLength(0)
  })

  it('uses hls.js when MSE exists even if canPlayType says "maybe" (current Chrome)', async () => {
    canPlay = 'maybe'
    act(() => root.render(<HlsVideo src="https://cdn.example/a.m3u8" />))
    await flush()
    expect(instances).toHaveLength(1)
    expect(video().getAttribute('src')).toBeNull()
  })

  it('uses native HLS only when MSE is unavailable (iOS Safari)', async () => {
    noMse()
    canPlay = 'maybe'
    act(() => root.render(<HlsVideo src="https://cdn.example/a.m3u8" />))
    await flush()
    expect(video().getAttribute('src')).toBe('https://cdn.example/a.m3u8')
    expect(instances).toHaveLength(0)
  })

  it('falls back to native when hls.js reports unsupported but the browser can play HLS', async () => {
    hlsState.supported = false
    canPlay = 'maybe'
    act(() => root.render(<HlsVideo src="https://cdn.example/a.m3u8" />))
    await flush()
    expect(video().getAttribute('src')).toBe('https://cdn.example/a.m3u8')
    expect(instances).toHaveLength(0)
  })

  it('shows the unavailable state with neither MSE nor native HLS', async () => {
    noMse()
    const onError = vi.fn()
    act(() => root.render(<HlsVideo src="https://cdn.example/a.m3u8" onError={onError} />))
    await flush()
    expect(container.textContent).toContain('Video unavailable — try again')
    expect(onError).toHaveBeenCalledOnce()
  })

  it('loads hls.js, and destroys it on src change and unmount', async () => {
    act(() => root.render(<HlsVideo src="https://cdn.example/a.m3u8" />))
    await flush()
    expect(instances).toHaveLength(1)
    expect(instances[0].loadSource).toHaveBeenCalledWith('https://cdn.example/a.m3u8')
    expect(instances[0].attachMedia).toHaveBeenCalledWith(video())

    act(() => root.render(<HlsVideo src="https://cdn.example/b.m3u8" />))
    await flush()
    expect(instances[0].destroy).toHaveBeenCalledOnce()
    expect(instances).toHaveLength(2)
    expect(instances[1].loadSource).toHaveBeenCalledWith('https://cdn.example/b.m3u8')

    act(() => root.unmount())
    expect(instances[1].destroy).toHaveBeenCalledOnce()
    root = createRoot(container) // so afterEach can unmount safely
  })

  it('a fatal hls.js error shows the unavailable state; non-fatal does not; Retry reloads', async () => {
    const onError = vi.fn()
    act(() => root.render(<HlsVideo src="https://cdn.example/a.m3u8" onError={onError} />))
    await flush()
    const h = instances[0].handlers.hlsError
    act(() => h('hlsError', { fatal: false, details: 'bufferStalledError' }))
    expect(container.querySelector('[role=alert]')).toBeNull()

    act(() => h('hlsError', { fatal: true, details: 'manifestLoadError' }))
    expect(container.textContent).toContain('Video unavailable — try again')
    expect(instances[0].destroy).toHaveBeenCalled()
    expect(onError).toHaveBeenCalledWith('HLS error: manifestLoadError')

    act(() => (container.querySelector('[role=alert] button') as HTMLButtonElement).click())
    await flush()
    expect(container.querySelector('[role=alert]')).toBeNull()
    expect(instances).toHaveLength(2)
  })

  it('forwards videoRef to the <video> element', async () => {
    const ref = { current: null as HTMLVideoElement | null }
    act(() => root.render(<HlsVideo src="https://cdn.example/clip.mp4" videoRef={ref} />))
    expect(ref.current).toBe(video())
  })
})
