import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { buildSnippet, firstOtherLang, nextGoodRef, reconcileCompare, resolvePassage } from '../../src/app/embedBuilder'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const FAKE_KEY = 'fake-key-ZZ9988776655'

vi.mock('../../src/app/env', () => ({ APP_KEY: 'fake-key-ZZ9988776655', EMBED_BASE_URL: undefined }))
vi.mock('../../src/app/state/LangContext', () => ({ useLang: () => ({ lang: 'en' }) }))

describe('buildSnippet', () => {
  const base = { ref: 'JHN.3', lang: 'es' as const, variant: 'card' as const, showText: true, baseUrl: 'https://cdn.test' }
  it('includes show-text only when on', () => {
    expect(buildSnippet(base)).toContain('variant="card" show-text app-key="YOUR_APP_KEY"></bp-video>')
    const off = buildSnippet({ ...base, showText: false })
    expect(off).not.toContain('show-text')
    expect(off).toContain('variant="card" app-key="YOUR_APP_KEY"')
  })
  it('uses the base url, defaulting to localhost', () => {
    expect(buildSnippet(base)).toContain('src="https://cdn.test/bp-video.js"')
    expect(buildSnippet({ ...base, baseUrl: undefined })).toContain('src="http://localhost:5173/bp-video.js"')
  })
})

describe('comparison language', () => {
  it('first other language', () => {
    expect(firstOtherLang('en')).toBe('es')
    expect(firstOtherLang('es')).toBe('en')
  })
  it('switches comparison when it collides with the chosen language', () => {
    expect(reconcileCompare('fr', 'fr')).toBe('en')
    expect(reconcileCompare('es', 'es')).toBe('en')
    expect(reconcileCompare('en', 'pt')).toBe('pt')
  })
})

describe('passage validation', () => {
  it('accepts human and USFM input', () => {
    expect(resolvePassage('John 3')).toEqual({ ok: true, usfm: 'JHN.3' })
    expect(resolvePassage('1 cor 13:4-5')).toEqual({ ok: true, usfm: '1CO.13.4-5' })
    expect(resolvePassage('JHN.3')).toEqual({ ok: true, usfm: 'JHN.3' })
  })
  it('keeps last good ref on invalid input', () => {
    expect(nextGoodRef('zzz nonsense', 'JHN.3')).toBe('JHN.3')
    expect(nextGoodRef('', 'JHN.3')).toBe('JHN.3')
    expect(nextGoodRef('Psalm 23', 'JHN.3')).toBe('PSA.23')
  })
})

describe('EmbedPage', () => {
  let root: Root
  let host: HTMLDivElement
  beforeEach(() => {
    // Real <bp-video> elements fetch; never hit the network from tests.
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 404 })))
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  })

  async function render() {
    const { default: EmbedPage } = await import('../../src/app/pages/EmbedPage')
    await act(async () => root.render(<EmbedPage />))
  }

  it('snippet shows the placeholder, never the real key; previews use the real key', async () => {
    await render()
    const snippet = host.querySelector('[data-testid="embed-snippet"]')!.textContent!
    expect(snippet).toContain('YOUR_APP_KEY')
    expect(snippet).not.toContain(FAKE_KEY)
    expect(snippet).not.toContain(FAKE_KEY.slice(0, 8))
    const previews = host.querySelectorAll('bp-video')
    expect(previews).toHaveLength(2)
    expect(previews[0].getAttribute('app-key')).toBe(FAKE_KEY)
    expect(previews[0].getAttribute('lang')).toBe('en')
    expect(previews[1].getAttribute('lang')).toBe('es')
    expect(previews[0].hasAttribute('show-text')).toBe(true)
  })

  it('hint explains the dev server serves dist-embed and how to host elsewhere', async () => {
    await render()
    const hint = host.querySelector('.embed-snippet__hint')!.textContent!
    expect(hint).toBe(
      'Run npm run build:embed first — the dev server then serves bp-video.js from dist-embed/. ' +
        'To host elsewhere, copy both files in dist-embed/ and set VITE_EMBED_BASE_URL.',
    )
  })

  it('invalid input shows an error and keeps the last good preview', async () => {
    await render()
    const input = host.querySelector<HTMLInputElement>('#embed-passage')!
    const set = (v: string) =>
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
    set('Psalm 23')
    expect(host.querySelector('bp-video')!.getAttribute('ref')).toBe('PSA.23')
    set('not a book')
    expect(host.querySelector('[role="alert"]')).not.toBeNull()
    expect(host.querySelector('bp-video')!.getAttribute('ref')).toBe('PSA.23')
    set('John 1')
    expect(host.querySelector('[role="alert"]')).toBeNull()
    expect(host.querySelector('bp-video')!.getAttribute('ref')).toBe('JHN.1')
  })

  it('comparison select excludes the chosen language and follows changes', async () => {
    await render()
    const lang = host.querySelector<HTMLSelectElement>('#embed-lang')!
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(lang, 'es')
      lang.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const cmp = host.querySelector<HTMLSelectElement>('select[aria-label="Comparison language"]')!
    expect([...cmp.options].map((o) => o.value)).toEqual(['en', 'pt', 'fr'])
    expect(host.querySelectorAll('bp-video')[1].getAttribute('lang')).toBe('en')
  })

  describe('copy', () => {
    const click = async () => {
      const btn = [...host.querySelectorAll('button')].find((b) => /^(Copy|Copied)$/.test(b.textContent ?? ''))!
      await act(async () => btn.click())
      return btn
    }
    afterEach(() => vi.useRealTimers())

    it('shows Copied, announces it, then clears after the timer', async () => {
      vi.useFakeTimers()
      const writeText = vi.fn().mockResolvedValue(undefined)
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
      await render()
      const btn = await click()
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining('YOUR_APP_KEY'))
      expect(btn.textContent).toBe('Copied')
      expect(host.querySelector('[role="status"]')!.textContent).toBe('Copied to clipboard')
      await act(async () => vi.advanceTimersByTime(2100))
      expect(btn.textContent).toBe('Copy')
      expect(host.querySelector('[role="status"]')!.textContent).toBe('')
    })

    it('shows a manual-copy message when every method fails', async () => {
      const writeText = vi.fn().mockRejectedValue(new Error('denied'))
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
      document.execCommand = vi.fn(() => false)
      await render()
      const btn = await click()
      expect(btn.textContent).toBe('Copy')
      expect(host.querySelector('[role="status"]')!.textContent).toBe('Press Ctrl/Cmd+C to copy')
    })
  })
})
