import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import PlayerSheet from '../../src/app/components/PlayerSheet'
import { LangProvider } from '../../src/app/state/LangContext'
import { parseRef } from '../../src/api/usfm'
import { __resetCatalogCache } from '../../src/api/catalog'
import type { ParsedRef, Video } from '../../src/api/types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('hls.js', () => ({ default: class { static isSupported = () => false } }))

const video: Video = {
  key: 'en:1',
  title: 'Synthetic Video',
  description: 'A test description.',
  passages: ['EXO.20.13', 'NUM.35.6', 'NUM.35.7'].map((id) => parseRef(id) as ParsedRef),
  rawPassages: ['EXO.20.13', 'NUM.35.6', 'NUM.35.7'],
  runtime: 222,
  thumbnail: 'https://cdn.example/t.jpg',
  hls: 'https://cdn.example/v.m3u8',
  shareUrl: 'https://www.bible.com/videos/1',
  lang: 'en',
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  __resetCatalogCache()
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {}))) // never settles: the sheet needs no data
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockImplementation(() => 'maybe')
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

function render(onClose = vi.fn()) {
  act(() =>
    root.render(
      <LangProvider appKey="test-key">
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <button type="button" id="outside">
            page behind
          </button>
          <PlayerSheet video={video} onClose={onClose} />
        </MemoryRouter>
      </LangProvider>,
    ),
  )
  return onClose
}

function tab(shiftKey = false) {
  const e = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true })
  ;(document.activeElement ?? document.body).dispatchEvent(e)
  return e
}

const focusables = () =>
  [...document.querySelectorAll<HTMLElement>('[role=dialog] a[href], [role=dialog] button, [role=dialog] video[controls]')]

describe('PlayerSheet focus trap', () => {
  it('focuses the close button when opened', () => {
    render()
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Close player')
  })

  it('Tab from the last focusable returns to the first', () => {
    render()
    const items = focusables()
    expect(items.length).toBeGreaterThan(2)
    items[items.length - 1].focus()
    const e = tab()
    expect(e.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(items[0])
  })

  it('Shift+Tab from the first focusable goes to the last', () => {
    render()
    const items = focusables()
    items[0].focus()
    const e = tab(true)
    expect(e.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(items[items.length - 1])
  })

  it('leaves Tab alone in the middle of the dialog', () => {
    render()
    focusables()[1].focus()
    expect(tab().defaultPrevented).toBe(false)
  })

  it('pulls focus back in when it is on the page behind', () => {
    render()
    ;(document.getElementById('outside') as HTMLElement).focus()
    tab()
    expect(document.activeElement).toBe(focusables()[0])
  })

  it('Escape closes', () => {
    const onClose = render()
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(onClose).toHaveBeenCalledOnce()
  })
})
