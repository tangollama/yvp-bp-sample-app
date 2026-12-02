import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import HlsVideo from '../../src/app/components/HlsVideo'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const instances: { loadSource: ReturnType<typeof vi.fn>; attachMedia: ReturnType<typeof vi.fn>; destroy: ReturnType<typeof vi.fn> }[] = []
vi.mock('hls.js', () => {
  class FakeHls {
    static isSupported = () => true
    loadSource = vi.fn()
    attachMedia = vi.fn()
    destroy = vi.fn()
    constructor() {
      instances.push(this)
    }
  }
  return { default: FakeHls }
})

let container: HTMLDivElement
let root: Root
let canPlay = ''

beforeEach(() => {
  instances.length = 0
  canPlay = ''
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
})

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
const video = () => container.querySelector('video')!

describe('HlsVideo', () => {
  it('sets an .mp4 src directly without hls.js', async () => {
    act(() => root.render(<HlsVideo src="https://cdn.example/clip.mp4?sig=1" muted />))
    await flush()
    expect(video().getAttribute('src')).toBe('https://cdn.example/clip.mp4?sig=1')
    expect(instances).toHaveLength(0)
  })

  it('uses native HLS when the browser supports it', async () => {
    canPlay = 'maybe'
    act(() => root.render(<HlsVideo src="https://cdn.example/a.m3u8" />))
    await flush()
    expect(video().getAttribute('src')).toBe('https://cdn.example/a.m3u8')
    expect(instances).toHaveLength(0)
  })

  it('loads hls.js otherwise, and destroys it on src change and unmount', async () => {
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

  it('forwards videoRef to the <video> element', async () => {
    const ref = { current: null as HTMLVideoElement | null }
    act(() => root.render(<HlsVideo src="https://cdn.example/clip.mp4" videoRef={ref} />))
    expect(ref.current).toBe(video())
  })
})
