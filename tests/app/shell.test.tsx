import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import fixture from '../fixtures/videos.sample.json'
import { LangProvider, useLang } from '../../src/app/state/LangContext'
import TopBar from '../../src/app/components/TopBar'
import ErrorState from '../../src/app/components/ErrorState'
import { RateLimitError } from '../../src/api/http'
import { __resetCatalogCache } from '../../src/api/catalog'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const BIBLES: Record<string, string> = { '3034': 'BSB', '128': 'NVI-S', '129': 'NVI', '93': 'LSG' }

function fakeFetch(url: string): Promise<Response> {
  const path = new URL(url).pathname.replace('/v1', '')
  const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }))
  if (path === '/videos') return json(fixture)
  const books = /^\/bibles\/(\d+)\/books$/.exec(path)
  if (books) return json({ data: [{ id: 'GEN', title: books[1] === '128' ? 'Génesis' : 'Genesis' }] })
  const bible = /^\/bibles\/(\d+)$/.exec(path)
  if (bible) return json({ id: Number(bible[1]), abbreviation: BIBLES[bible[1]], copyright: `© ${BIBLES[bible[1]]}` })
  return Promise.resolve(new Response('', { status: 404 }))
}

const FUTURE = { v7_startTransition: true, v7_relativeSplatPath: true }

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  __resetCatalogCache()
  localStorage.clear()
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

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })

function Probe() {
  const { catalog, bookName } = useLang()
  return <output data-testid="probe">{`${catalog?.length ?? 'none'}|${bookName('GEN')}`}</output>
}

describe('LangProvider + TopBar', () => {
  it('shows the Bible label for the language and switches it, persisting lang', async () => {
    act(() =>
      root.render(
        <LangProvider appKey="test-key">
          <MemoryRouter future={FUTURE} initialEntries={['/read/GEN.1']}>
            <TopBar />
            <Probe />
          </MemoryRouter>
        </LangProvider>,
      ),
    )
    await flush()
    const label = () => container.querySelector('.version__bible')!.textContent
    const probe = () => container.querySelector('[data-testid=probe]')!.textContent
    expect(label()).toBe('BSB')
    expect(probe()).toMatch(/^[1-9]\d*\|Genesis$/)

    const select = container.querySelector('select')!
    act(() => {
      select.value = 'es'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await flush()
    expect(label()).toBe('NVI-S')
    expect(probe()).toMatch(/^[1-9]\d*\|Génesis$/)
    expect(document.documentElement.lang).toBe('es')
    expect(JSON.parse(localStorage.getItem('bpv:lang')!).v).toBe('es')
  })

  it('renders the four languages with their native names', async () => {
    act(() =>
      root.render(
        <LangProvider appKey="test-key">
          <MemoryRouter future={FUTURE}>
            <TopBar />
          </MemoryRouter>
        </LangProvider>,
      ),
    )
    await flush()
    const options = [...container.querySelectorAll('option')].map((o) => o.textContent)
    expect(options).toEqual(['English', 'Español', 'Português', 'Français'])
  })
})

describe('ErrorState', () => {
  it('says "Busy, try again in a moment" for a RateLimitError and retries on click', () => {
    const onRetry = vi.fn()
    act(() => root.render(<ErrorState error={new RateLimitError()} onRetry={onRetry} />))
    expect(container.textContent).toContain('Busy, try again in a moment')
    act(() => container.querySelector('button')!.click())
    expect(onRetry).toHaveBeenCalledOnce()
  })
})
