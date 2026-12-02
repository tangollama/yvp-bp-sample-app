import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import fixture from '../fixtures/videos.sample.json'
import { LangProvider } from '../../src/app/state/LangContext'
import SearchPage from '../../src/app/pages/SearchPage'
import { __resetCatalogCache } from '../../src/api/catalog'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let passageCalls = 0
let passageMode: 'rate' | 'ok' = 'rate'

function fakeFetch(url: string): Promise<Response> {
  const path = new URL(url).pathname.replace('/v1', '')
  const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }))
  if (path === '/videos') return json(fixture)
  if (path === '/search-unified') return json({ verses: [{ reference: 'JHN.3.16' }], videos: [] })
  if (path === '/search-videos') return json({ videos: [] })
  if (/^\/bibles\/\d+\/books$/.test(path)) return json({ data: [] })
  if (/^\/bibles\/\d+$/.test(path)) return json({ id: 3034, abbreviation: 'BSB', copyright: '© BSB' })
  if (path.includes('/passages/')) {
    passageCalls++
    if (passageMode === 'rate') return Promise.resolve(new Response('slow down', { status: 429, headers: { 'Retry-After': '0' } }))
    return json({ reference: 'John 3:16', content: 'For God so loved the world' })
  }
  return Promise.resolve(new Response('', { status: 404 }))
}

let container: HTMLDivElement
let root: Root
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 20)) })

beforeEach(() => {
  __resetCatalogCache()
  localStorage.clear()
  passageCalls = 0
  passageMode = 'rate'
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(private cb: (e: { isIntersecting: boolean }[]) => void) {}
      observe() {
        this.cb([{ isIntersecting: true }])
      }
      disconnect() {}
    },
  )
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

describe('SearchPage verse rows', () => {
  it('shows Busy with retry on rate limit, then loads text and attribution after retry', async () => {
    act(() =>
      root.render(
        <LangProvider appKey="k">
          <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }} initialEntries={['/search?q=forgiveness']}>
            <SearchPage />
          </MemoryRouter>
        </LangProvider>,
      ),
    )
    for (let i = 0; i < 6; i++) await flush()
    const row = () => container.querySelector('.verse-row')!
    expect(row().textContent).toContain('Busy')
    const retry = container.querySelector<HTMLButtonElement>('.verse-row__retry')!
    expect(retry).toBeTruthy()
    // The retry button is a sibling of the row link, never nested inside it.
    expect(retry.closest('a')).toBeNull()
    expect(row().contains(retry)).toBe(true)
    expect(row().querySelector('a')!.getAttribute('href')).toBe('/read/JHN.3.16')
    expect(container.querySelector('.attribution')?.textContent).toBe('© BSB')
    passageMode = 'ok'
    act(() => retry.click())
    await flush()
    expect(row().textContent).toContain('For God so loved the world')
    expect(passageCalls).toBeGreaterThan(1)
  })
})
