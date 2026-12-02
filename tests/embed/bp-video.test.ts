import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fixture from '../fixtures/videos.sample.json'
import '../../src/embed/index'
import { BpVideoElement } from '../../src/embed/bp-video'
import { __resetCatalogCache } from '../../src/api/catalog'

const raws = (fixture as any).data as any[]
let keyN = 0
const newKey = () => `test-key-${++keyN}`

type Handler = (url: string) => Response | undefined
function mockFetch(opts: { videos?: (lang: string) => Response; extra?: Handler } = {}) {
  const calls: string[] = []
  const fn = vi.fn(async (input: any, init?: any) => {
    const url = String(input)
    calls.push(url)
    const lang = init?.headers?.['Accept-Language'] ?? 'en'
    const custom = opts.extra?.(url)
    if (custom) return custom
    if (url.includes('/videos')) {
      return opts.videos
        ? opts.videos(lang)
        : new Response(JSON.stringify({ data: raws.map((r) => ({ ...r, language_tag: lang })) }), { status: 200 })
    }
    if (/\/bibles\/\d+\/books/.test(url))
      return new Response(JSON.stringify({ data: [{ id: 'EXO', title: 'Exodus' }, { id: 'JHN', title: 'John' }] }), { status: 200 })
    if (/\/passages\//.test(url))
      return new Response(JSON.stringify({ reference: 'Exodus 20:13', content: 'You shall not murder.' }), { status: 200 })
    if (/\/bibles\/\d+$/.test(url))
      return new Response(JSON.stringify({ id: 3034, abbreviation: 'BSB', copyright: 'BSB attribution text' }), { status: 200 })
    return new Response('', { status: 404 })
  })
  globalThis.fetch = fn as any
  return { calls, fn }
}

function make(attrs: Record<string, string>): BpVideoElement {
  const el = document.createElement('bp-video') as BpVideoElement
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}
const text = (el: Element) => el.shadowRoot!.textContent ?? ''
async function waitFor(fn: () => boolean, ms = 2000) {
  const t = Date.now()
  while (!fn()) {
    if (Date.now() - t > ms) throw new Error('timeout; shadow text: ' + document.body.innerHTML)
    await new Promise((r) => setTimeout(r, 5))
  }
}
const settled = (el: Element) => () => !!el.shadowRoot!.querySelector('.wrap,.row') && !el.shadowRoot!.querySelector('[aria-busy]')

const realFetch = globalThis.fetch
beforeEach(() => {
  __resetCatalogCache()
  localStorage.clear()
  document.body.innerHTML = ''
})
afterEach(() => {
  globalThis.fetch = realFetch
})

describe('<bp-video>', () => {
  it('is defined once and idempotent', async () => {
    expect(customElements.get('bp-video')).toBe(BpVideoElement)
    await import('../../src/embed/index')
    expect(customElements.get('bp-video')).toBe(BpVideoElement)
  })

  it('renders the best-match title for EXO.20', async () => {
    mockFetch()
    const el = make({ ref: 'EXO.20', 'app-key': newKey() })
    await waitFor(settled(el))
    expect(text(el)).toContain('6th Commandment: Do Not Kill')
    expect(text(el)).toContain('Exodus 20')
    expect(el.shadowRoot!.querySelector('img')).toBeTruthy()
  })

  it('shows verse text followed by attribution with show-text', async () => {
    mockFetch()
    const el = make({ ref: 'EXO.20.13', 'show-text': '', 'app-key': newKey() })
    await waitFor(settled(el))
    const t = text(el)
    expect(t).toContain('You shall not murder.')
    expect(t.indexOf('BSB attribution text')).toBeGreaterThan(t.indexOf('You shall not murder.'))
  })

  it('shares one catalog request sequence across elements with the same key', async () => {
    const { calls } = mockFetch()
    const key = newKey()
    const a = make({ ref: 'EXO.20', 'app-key': key })
    const b = make({ ref: 'PSA.1', 'app-key': key })
    await waitFor(() => settled(a)() && settled(b)())
    expect(calls.filter((u) => u.includes('/videos')).length).toBe(1)
    expect(BpVideoElement.clientFor(key)).toBe(BpVideoElement.clientFor(key))
  })

  it('lang=fr with no matching French video says so and links Bible.com', async () => {
    mockFetch({
      videos: () =>
        new Response(JSON.stringify({ data: [{ ...raws[0], language_tag: 'fr' }] }), { status: 200 }),
    })
    const el = make({ ref: 'JHN.3', lang: 'fr', 'app-key': newKey() })
    await waitFor(settled(el))
    expect(text(el)).toContain('No French video for this passage yet')
    const a = el.shadowRoot!.querySelector('a')!
    expect(a.getAttribute('href')).toBe('https://www.bible.com/bible/93/JHN.3.1-3')
  })

  it('a same-book-only (score 1) hit is not a match', async () => {
    mockFetch({
      videos: () =>
        new Response(
          JSON.stringify({ data: [{ ...raws[0], passage_ids: ['JHN.1.1'], title: 'Wrong Chapter' }] }),
          { status: 200 },
        ),
    })
    const el = make({ ref: 'JHN.3', 'app-key': newKey() })
    await waitFor(settled(el))
    expect(text(el)).toContain('No English video')
    expect(text(el)).not.toContain('Wrong Chapter')
  })

  it('empty catalog (204) renders the license message', async () => {
    mockFetch({ videos: () => new Response(null, { status: 204 }) })
    const el = make({ ref: 'EXO.20', 'app-key': newKey() })
    await waitFor(settled(el))
    expect(text(el)).toContain('This app key needs the BibleProject video license')
    expect(el.shadowRoot!.querySelector('a')!.getAttribute('href')).toBe(
      'https://platform.youversion.com/platform/licenses',
    )
  })

  it('403 renders the license message', async () => {
    mockFetch({ videos: () => new Response('no', { status: 403 }) })
    const el = make({ ref: 'EXO.20', 'app-key': newKey() })
    await waitFor(settled(el))
    expect(text(el)).toContain('needs the BibleProject video license')
  })

  it('429 renders Busy with a retry that re-runs the load', async () => {
    let busy = true
    mockFetch({
      videos: (lang) =>
        busy
          ? new Response('slow', { status: 429, headers: { 'Retry-After': '0' } })
          : new Response(JSON.stringify({ data: raws.map((r) => ({ ...r, language_tag: lang })) }), { status: 200 }),
    })
    const el = make({ ref: 'EXO.20', 'app-key': newKey() })
    await waitFor(() => text(el).includes('Busy, try again'))
    busy = false
    ;(el.shadowRoot!.querySelector('[data-retry]') as HTMLElement).click()
    await waitFor(() => text(el).includes('6th Commandment'))
  })

  it('re-renders when ref changes', async () => {
    mockFetch()
    const el = make({ ref: 'EXO.20', 'app-key': newKey() })
    await waitFor(() => text(el).includes('6th Commandment'))
    el.setAttribute('ref', 'PSA.1')
    await waitFor(() => text(el).includes('The Book of Psalms'))
    expect(text(el)).not.toContain('6th Commandment')
  })

  it('compact and inline variants render', async () => {
    mockFetch()
    const key = newKey()
    const c = make({ ref: 'EXO.20', variant: 'compact', 'app-key': key })
    const i = make({ ref: 'EXO.20', variant: 'inline', 'app-key': key })
    await waitFor(() => settled(c)() && settled(i)())
    expect(c.shadowRoot!.querySelector('.row')).toBeTruthy()
    expect(i.shadowRoot!.querySelector('video')).toBeTruthy()
  })

  it('card play swaps the thumbnail for a video', async () => {
    mockFetch()
    const el = make({ ref: 'EXO.20', 'app-key': newKey() })
    await waitFor(settled(el))
    ;(el.shadowRoot!.querySelector('.play') as HTMLElement).click()
    expect(el.shadowRoot!.querySelector('video')).toBeTruthy()
  })
})
