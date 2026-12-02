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
let passageCalls: string[] = []

function fakeFetch(url: string): Promise<Response> {
  const path = new URL(url).pathname.replace('/v1', '')
  const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }))
  if (path === '/videos') return json(fixture)
  if (/^\/bibles\/\d+\/books$/.test(path)) return json({ data: [] })
  if (/^\/bibles\/\d+$/.test(path)) return json({ id: 3034, abbreviation: 'BSB', copyright: '© Test Bible' })
  const passage = /\/passages\/(.+)$/.exec(path)
  if (passage) {
    passageCalls.push(passage[1])
    if (!passageOk) return Promise.resolve(new Response('nope', { status: 500 }))
    return json({ reference: 'Genesis 1:26', content: 'Synthetic verse text.' })
  }
  return Promise.resolve(new Response('', { status: 404 }))
}

const FUTURE = { v7_startTransition: true, v7_relativeSplatPath: true }
let container: HTMLDivElement
let root: Root
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 20)) })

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

beforeEach(() => {
  __resetCatalogCache()
  localStorage.clear()
  passageOk = true
  passageCalls = []
  vi.stubGlobal('fetch', vi.fn((u: string) => fakeFetch(u)))
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

describe('FeedPage', () => {
  it('redirects an invalid ref to /feed/GEN.1', async () => {
    renderAt('/feed/NOPE.1')
    await flush()
    expect(container.querySelector('[data-testid=where]')!.textContent).toBe('/feed/GEN.1')
  })

  it('renders cards with at most 3 <video> elements, a repeat divider and an end card', async () => {
    renderAt('/feed/OBA.1') // no matches: fallback to the catalog
    await flush()
    const cards = container.querySelectorAll('.feed-card')
    expect(cards.length).toBe(fixture.data.length * 2)
    expect(container.querySelectorAll('video').length).toBeLessThanOrEqual(3)
    expect(container.textContent).toContain('You’ve seen these, starting over')
    expect(container.querySelector('.feed-end')).not.toBeNull()
  })

  it('shows verse text with attribution for the visible card and fetches at most two passages', async () => {
    renderAt('/feed/GEN.1')
    await flush()
    const first = container.querySelector('.feed-card')!
    expect(first.querySelector('.feed-card__chip')!.textContent).toBe('Genesis 1:26')
    expect(first.querySelector('.feed-card__verse')!.textContent).toBe('Synthetic verse text.')
    expect(first.querySelector('.feed-card__attribution')!.textContent).toBe('© Test Bible')
    expect(new Set(passageCalls).size).toBeLessThanOrEqual(2)
    expect(first.querySelector('a.feed-btn--secondary')!.getAttribute('href')).toBe('/read/GEN.1')
  })

  it('shows a quiet fallback when verse text fails', async () => {
    passageOk = false
    renderAt('/feed/GEN.1')
    await flush()
    await flush()
    expect(container.querySelector('.feed-card__verse-error')!.textContent).toBe('Verse text unavailable')
  })
})
