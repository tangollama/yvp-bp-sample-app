import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import HlsVideo from '../../src/app/components/HlsVideo'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// Simulates a chunk-load failure for the lazily imported hls.js.
vi.mock('hls.js', () => {
  throw new Error('Failed to fetch dynamically imported module')
})

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('MediaSource', class {})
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

it('shows "Video unavailable — try again" when hls.js fails to load, without an unhandled rejection', async () => {
  const onError = vi.fn()
  act(() => root.render(<HlsVideo src="https://cdn.example/a.m3u8" onError={onError} />))
  await act(async () => { await new Promise((r) => setTimeout(r, 10)) })
  expect(container.querySelector('[role=alert]')?.textContent).toContain('Video unavailable — try again')
  expect(onError).toHaveBeenCalledWith('Could not load the video player')
})
