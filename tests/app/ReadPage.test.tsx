import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import type { Video } from '../../src/api/types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const chapterHtml = [1, 2, 3].map((v) => `<span class="yv-v" v="${v}"></span><span>Synthetic verse ${v}.</span>`).join('')
const get = vi.fn(async (path: string) => ({ reference: 'x', content: chapterHtml, path }))
let catalog: Video[] | null = []
// Stable identities, like the real provider's memoized values.
const client = { get }
const bible = { abbreviation: 'TST', attribution: '© Test Bible' }
const reload = () => {}
const bookName = (id: string) => id

vi.mock('../../src/app/state/LangContext', () => ({
  useLang: () => ({ lang: 'en', client, bibleId: 3034, catalog, error: null, reload, bookName, bible }),
}))

const FUTURE = { v7_startTransition: true, v7_relativeSplatPath: true }
let host: HTMLDivElement
let root: Root

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>
}

async function renderAt(path: string) {
  const { default: ReadPage } = await import('../../src/app/pages/ReadPage')
  await act(async () =>
    root.render(
      <MemoryRouter future={FUTURE} initialEntries={[path]}>
        <Routes>
          <Route path="/read/:ref" element={<ReadPage />} />
        </Routes>
        <Where />
      </MemoryRouter>,
    ),
  )
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0))
  })
}

beforeEach(() => {
  get.mockClear()
  catalog = []
  Element.prototype.scrollIntoView = vi.fn()
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('ReadPage', () => {
  it('renders one rail, after the chapter heading and before the chapter text', async () => {
    await renderAt('/read/JHN.3')
    const rails = host.querySelectorAll('.rail')
    expect(rails).toHaveLength(1)
    const heading = host.querySelector('.passage__heading')!
    const text = host.querySelector('.chapter')!
    expect(heading.compareDocumentPosition(rails[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(rails[0].compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(host.querySelector('.attribution')!.textContent).toBe('© Test Bible')
  })

  it('a crafted huge verse range highlights only the verses that exist', async () => {
    await renderAt('/read/JHN.3.2-999999999')
    expect([...host.querySelectorAll('.yv-hit')].map((e) => e.textContent)).toEqual([
      'Synthetic verse 2.',
      'Synthetic verse 3.',
    ])
  })

  it('clamps an out-of-range chapter to the last chapter before fetching', async () => {
    await renderAt('/read/GEN.99')
    expect(host.querySelector('[data-testid="where"]')!.textContent).toBe('/read/GEN.50')
    const paths = get.mock.calls.map((c) => c[0])
    expect(paths.some((p) => p.includes('GEN.99'))).toBe(false)
    expect(paths.some((p) => p.endsWith('/passages/GEN.50'))).toBe(true)
  })

  it('shows the license message when the catalog is empty', async () => {
    await renderAt('/read/JHN.3')
    const empty = host.querySelector('.rail__empty')!
    expect(empty.textContent).toContain('This app key has no BibleProject videos')
    const a = empty.querySelector<HTMLAnchorElement>('a[href="https://platform.youversion.com/platform/licenses"]')!
    expect(a.target).toBe('_blank')
    expect(a.rel).toContain('noopener')
  })
})
