import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import fixture from '../fixtures/videos.sample.json'
import { LangProvider } from '../../src/app/state/LangContext'
import FeedPage from '../../src/app/pages/FeedPage'
import { __resetCatalogCache } from '../../src/api/catalog'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let passageOk = true
let emptyCatalog = false
let passageCalls: string[] = []

function fakeFetch(url: string): Promise<Response> {
  const path = new URL(url).pathname.replace('/v1', '')
  const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }))
  if (path === '/videos') return json(emptyCatalog ? { data: [] } : fixture)
  if (/^\/bibles\/\d+\/books$/.test(path)) return json({ data: [] })
  if (/^\/bibles\/\d+$/.test(path)) return json({ id: 3034, abbreviation: 'BSB', copyright: '© Test Bible' })
  const passage = /\/passages\/(.+)$/.exec(path)
  if (passage) {
    passageCalls.push(decodeURIComponent(passage[1]))
    if (!passageOk) return Promise.resolve(new Response('nope', { status: 500 }))
    return json({ reference: 'Synthetic 1:1', content: 'Synthetic verse text.' })
  }
  return Promise.resolve(new Response('', { status: 404 }))
}

/** Controllable IntersectionObserver: `show(i)` makes card i the >= 60% visible one. */
class FakeIO {
  static instances: FakeIO[] = []
  els = new Set<Element>()
  constructor(public cb: IntersectionObserverCallback) {
    FakeIO.instances.push(this)
  }
  observe(el: Element) {
    this.els.add(el)
  }
  unobserve(el: Element) {
    this.els.delete(el)
  }
  disconnect() {
    this.els.clear()
  }
  takeRecords() {
    return []
  }
}

function show(index: number) {
  act(() => {
    for (const io of FakeIO.instances) {
      const entries = [...io.els].map(
        (target) =>
          ({ target, isIntersecting: (target as HTMLElement).dataset.feedIndex === String(index) }) as IntersectionObserverEntry,
      )
      if (entries.length) io.cb(entries, io as unknown as IntersectionObserver)
    }
  })
}

/** Poll an assertion inside act() until it passes (like testing-library's waitFor). */
async function waitFor(assert: () => void, timeout = 1500) {
  const start = Date.now()
  for (;;) {
    try {
      assert()
      return
    } catch (e) {
      if (Date.now() - start > timeout) throw e
      await act(async () => {
        await new Promise((r) => setTimeout(r, 10))
      })
    }
  }
}

const FUTURE = { v7_startTransition: true, v7_relativeSplatPath: true }
let container: HTMLDivElement
let root: Root
let playing: Set<HTMLMediaElement>
let scrolledTo: HTMLElement[]
let scrollOpts: (ScrollIntoViewOptions | undefined)[]

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>
}

function renderAt(path: string) {
  act(() =>
    root.render(
      <LangProvider appKey="test-key">
        <MemoryRouter future={FUTURE} initialEntries={[path]}>
          <Routes>
            <Route path="/feed/:ref" element={<FeedPage />} />
          </Routes>
          <Where />
        </MemoryRouter>
      </LangProvider>,
    ),
  )
}

const cards = () => [...container.querySelectorAll<HTMLElement>('.feed-card')]
const videoCards = () => cards().filter((c) => c.querySelector('video')).map((c) => Number(c.dataset.feedIndex))
const cardVideo = (i: number) => cards()[i].querySelector('video')!

async function ready(path: string) {
  renderAt(path)
  await waitFor(() => expect(cards().length).toBeGreaterThan(0))
  await waitFor(() => expect(FakeIO.instances.some((io) => io.els.size > 0)).toBe(true))
}

beforeEach(() => {
  __resetCatalogCache()
  localStorage.clear()
  passageOk = true
  emptyCatalog = false
  passageCalls = []
  FakeIO.instances = []
  playing = new Set()
  scrolledTo = []
  scrollOpts = []
  vi.stubGlobal('fetch', vi.fn((u: string) => fakeFetch(u)))
  vi.stubGlobal('IntersectionObserver', FakeIO)
  // Native HLS path so the HLS URL lands on video.src without hls.js.
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockImplementation(() => 'maybe')
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
    playing.add(this)
    return Promise.resolve()
  })
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    playing.delete(this)
  })
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  Element.prototype.scrollIntoView = function (this: HTMLElement, opts?: boolean | ScrollIntoViewOptions) {
    scrolledTo.push(this)
    scrollOpts.push(typeof opts === 'object' ? opts : undefined)
  }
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

describe('FeedPage', () => {
  it('redirects an invalid ref to /feed/GEN.1', async () => {
    renderAt('/feed/NOPE.1')
    await waitFor(() => expect(container.querySelector('[data-testid=where]')!.textContent).toBe('/feed/GEN.1'))
  })

  it('repeats the list once after a divider and ends with an end card', async () => {
    await ready('/feed/OBA.1') // no matches: catalog fallback
    expect(cards().length % 2).toBe(0)
    const half = cards().length / 2
    expect(cards()[half].textContent).toContain('You’ve seen these, starting over')
    expect(container.querySelector('.feed-end')).not.toBeNull()
  })

  it('continues past related videos through the rest of the catalog', async () => {
    await ready('/feed/OBA.1') // no matches: whole catalog
    const whole = cards().length
    act(() => root.unmount())
    root = createRoot(container)
    FakeIO.instances = []
    await ready('/feed/GEN.1') // related first, then the rest
    expect(cards().length).toBe(whole)
  })

  it('explains the video license when the catalog is empty', async () => {
    emptyCatalog = true
    renderAt('/feed/GEN.1')
    await waitFor(() => expect(container.textContent).toContain('This app key has no BibleProject videos'))
    const a = container.querySelector<HTMLAnchorElement>('a[href="https://platform.youversion.com/platform/licenses"]')!
    expect(a.target).toBe('_blank')
    expect(a.rel).toContain('noopener')
  })

  it('mounts <video> only for active ±1 and plays only the active card', async () => {
    await ready('/feed/OBA.1')
    expect(videoCards()).toEqual([0, 1])
    await waitFor(() => expect(playing.has(cardVideo(0))).toBe(true))

    const first = cardVideo(0)
    show(3)
    // The old card stops playing as soon as it leaves, before the settle delay.
    expect(playing.has(first)).toBe(false)
    await waitFor(() => expect(videoCards()).toEqual([2, 3, 4]))
    expect(container.querySelectorAll('video').length).toBe(3)
    await waitFor(() => expect(playing.has(cardVideo(3))).toBe(true))
    expect([...playing]).toEqual([cardVideo(3)])
    // Off-window cards show the poster image instead.
    expect(cards()[0].querySelector('img')).not.toBeNull()
  })

  it('does not mount video or fetch verses for cards passed during a fling', async () => {
    await ready('/feed/OBA.1')
    const usfm = (i: number) => cards()[i].dataset.usfm
    show(2)
    show(3)
    show(5)
    await waitFor(() => expect(videoCards()).toEqual([4, 5, 6]))
    for (const i of [2, 3]) {
      const u = usfm(i)
      if (u && u !== usfm(0) && u !== usfm(1) && u !== usfm(5) && u !== usfm(6)) expect(passageCalls).not.toContain(u)
    }
  })

  it('fetches verse text for the new active card and the one after it', async () => {
    await ready('/feed/OBA.1')
    const withUsfm = cards()
      .map((c) => ({ i: Number(c.dataset.feedIndex), u: c.dataset.usfm }))
      .filter((c) => c.u && c.i >= 2 && c.i < cards().length / 2)
    const target = withUsfm.find((c) => !passageCalls.includes(c.u!))!
    expect(target).toBeDefined()
    show(target.i - 1)
    await waitFor(() => expect(passageCalls).toContain(target.u))
  })

  it('uses the preview mp4 when present, else the HLS stream', async () => {
    await ready('/feed/OBA.1')
    expect(videoCards()).toEqual([0, 1])
    await waitFor(() => expect(cardVideo(0).getAttribute('src')).toBeTruthy())
    const all = [0, 1].map((i) => cardVideo(i).getAttribute('src') ?? '')
    // Fixture: the EXO.20.13 video has a preview; the others only have HLS.
    expect(all.some((s) => /preview\.mp4$/.test(s))).toBe(true)
    expect(all.some((s) => /playlist\.m3u8$/.test(s))).toBe(true)
    const mp4Card = cards().find((c) => /preview\.mp4$/.test(c.querySelector('video')?.getAttribute('src') ?? ''))!
    expect(mp4Card.querySelector('.feed-card__title')!.textContent).toMatch(/Commandment|Kill/i)
  })

  it('toggles mute when the video or pill is tapped', async () => {
    await ready('/feed/OBA.1')
    const pill = () => cards()[0].querySelector<HTMLButtonElement>('.feed-card__mute')!
    expect(cardVideo(0).muted).toBe(true)
    expect(pill().textContent).toBe('🔇 tap to unmute')
    act(() => cardVideo(0).dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(cardVideo(0).muted).toBe(false)
    expect(pill().getAttribute('aria-pressed')).toBe('true')
    expect(pill().textContent).toBe('🔊 tap to mute')
    act(() => pill().click())
    expect(cardVideo(0).muted).toBe(true)
  })

  it('ArrowDown scrolls to the next card, but not while typing in an input', async () => {
    await ready('/feed/OBA.1')
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    expect(scrolledTo.map((el) => el.dataset.feedIndex)).toEqual(['1'])

    const input = document.createElement('input')
    document.body.appendChild(input)
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    expect(scrolledTo).toHaveLength(1)
    input.remove()
  })

  it('one-card steps scroll smoothly; "Back to top" jumps instantly', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    await ready('/feed/OBA.1')
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }))
    })
    expect(scrollOpts[0]?.behavior).toBe('smooth')
    const end = container.querySelector<HTMLElement>('.feed-end')!
    show(Number(end.dataset.feedIndex))
    act(() => end.querySelector<HTMLButtonElement>('button')!.click())
    expect(scrolledTo[scrolledTo.length - 1].dataset.feedIndex).toBe('0')
    expect(scrollOpts[scrollOpts.length - 1]?.behavior).toBe('auto')
  })

  it('shows verse text with full attribution and links Read to the matched verse', async () => {
    await ready('/feed/GEN.1')
    const first = cards()[0]
    expect(first.querySelector('.feed-card__chip')!.textContent).toBe('Genesis 1:26')
    await waitFor(() => expect(first.querySelector('.feed-card__verse')?.textContent).toBe('Synthetic verse text.'))
    expect(first.querySelector('.feed-card__attribution')!.textContent).toBe('© Test Bible')
    expect(new Set(passageCalls).size).toBeLessThanOrEqual(2)
    expect(first.querySelector('a.feed-btn--secondary')!.getAttribute('href')).toBe('/read/GEN.1.26')
  })

  it('falls back to the seed chapter for Read when a card has no passage', async () => {
    await ready('/feed/OBA.1')
    const bare = cards().find((c) => !c.dataset.usfm)!
    expect(bare).toBeDefined()
    expect(bare.querySelector('.feed-card__chip')).toBeNull()
    expect(bare.querySelector('a.feed-btn--secondary')!.getAttribute('href')).toBe('/read/OBA.1')
  })

  it('shows a quiet fallback when verse text fails, and retries on revisit', async () => {
    passageOk = false
    await ready('/feed/GEN.1')
    await waitFor(() =>
      expect(cards()[0].querySelector('.feed-card__verse-error')?.textContent).toBe('Verse text unavailable'),
    )
    const firstUsfm = cards()[0].dataset.usfm!
    const before = passageCalls.filter((u) => u === firstUsfm).length
    passageOk = true
    show(2)
    await waitFor(() => expect(videoCards()).toContain(3))
    show(0)
    await waitFor(() => expect(passageCalls.filter((u) => u === firstUsfm).length).toBeGreaterThan(before))
    await waitFor(() => expect(cards()[0].querySelector('.feed-card__verse')?.textContent).toBe('Synthetic verse text.'))
  })
})
