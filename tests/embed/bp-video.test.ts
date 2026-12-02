import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fixture from '../fixtures/videos.sample.json'
import '../../src/embed/index'
import { BpVideoElement } from '../../src/embed/bp-video'
import { __resetCatalogCache } from '../../src/api/catalog'

const hlsMock = vi.hoisted(() => ({ instances: [] as any[] }))
vi.mock('hls.js', () => {
  class FakeHls {
    static isSupported = () => true
    static Events = { ERROR: 'hlsError' }
    handlers: Record<string, (e: any, d: any) => void> = {}
    loaded = ''
    destroy = vi.fn()
    constructor() { hlsMock.instances.push(this) }
    on(ev: string, fn: any) { this.handlers[ev] = fn }
    loadSource(u: string) { this.loaded = u }
    attachMedia() {}
  }
  return { default: FakeHls }
})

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

  it('omits verse text when the Bible (attribution) fails to load', async () => {
    mockFetch({ extra: (url) => (/\/bibles\/\d+$/.test(url) ? new Response('boom', { status: 500 }) : undefined) })
    const el = make({ ref: 'EXO.20.13', 'show-text': '', 'app-key': newKey() })
    await waitFor(settled(el))
    expect(text(el)).toContain('6th Commandment: Do Not Kill')
    expect(text(el)).not.toContain('You shall not murder.')
    expect(el.shadowRoot!.querySelector('.verse')).toBeNull()
    expect(text(el)).toContain('Videos © BibleProject')
  })

  it('omits verse text when the passage fails to load', async () => {
    mockFetch({ extra: (url) => (/\/passages\//.test(url) ? new Response('boom', { status: 500 }) : undefined) })
    const el = make({ ref: 'EXO.20.13', 'show-text': '', 'app-key': newKey() })
    await waitFor(settled(el))
    expect(el.shadowRoot!.querySelector('.verse')).toBeNull()
    expect(el.shadowRoot!.querySelector('.attr')).toBeNull()
  })

  it('compact with show-text renders verse, attribution and credit beneath the row', async () => {
    mockFetch()
    const el = make({ ref: 'EXO.20.13', variant: 'compact', 'show-text': '', 'app-key': newKey() })
    await waitFor(settled(el))
    const t = text(el)
    expect(el.shadowRoot!.querySelector('.row')).toBeTruthy()
    expect(t).toContain('You shall not murder.')
    expect(t.indexOf('BSB attribution text')).toBeGreaterThan(t.indexOf('You shall not murder.'))
    expect(t).toContain('Videos © BibleProject')
  })

  it('compact without show-text still shows the BibleProject credit', async () => {
    mockFetch()
    const el = make({ ref: 'EXO.20', variant: 'compact', 'app-key': newKey() })
    await waitFor(settled(el))
    expect(text(el)).toContain('Videos © BibleProject')
    expect(el.shadowRoot!.querySelector('.verse')).toBeNull()
  })

  it('sends the trimmed app-key', async () => {
    const { fn } = mockFetch()
    const key = newKey()
    const el = make({ ref: 'EXO.20', 'app-key': `  ${key}  ` })
    await waitFor(settled(el))
    const sent = (fn.mock.calls as any[]).map(([, init]) => init?.headers?.['X-YVP-App-Key'])
    expect(sent.length).toBeGreaterThan(0)
    expect(sent.every((k) => k === key)).toBe(true)
  })

  it('shares one catalog request sequence per key, not across keys', async () => {
    const { calls } = mockFetch()
    const key = newKey()
    const a = make({ ref: 'EXO.20', 'app-key': key })
    const b = make({ ref: 'PSA.1', 'app-key': key })
    await waitFor(() => settled(a)() && settled(b)())
    expect(calls.filter((u) => u.includes('/videos')).length).toBe(1)
    expect(BpVideoElement.clientFor(key)).toBe(BpVideoElement.clientFor(key))

    // A different key must run its own load (bypass the per-lang localStorage cache).
    const spy = vi.spyOn(localStorage, 'getItem').mockReturnValue(null)
    const c = make({ ref: 'EXO.20', 'app-key': newKey() })
    await waitFor(settled(c))
    spy.mockRestore()
    expect(calls.filter((u) => u.includes('/videos')).length).toBe(2)
  })

  it('empty result for one key does not poison another key', async () => {
    let empty = true
    mockFetch({
      videos: (lang) =>
        empty
          ? new Response(null, { status: 204 })
          : new Response(JSON.stringify({ data: raws.map((r) => ({ ...r, language_tag: lang })) }), { status: 200 }),
    })
    const bad = make({ ref: 'EXO.20', 'app-key': newKey() })
    await waitFor(() => text(bad).includes('license'))
    empty = false
    const good = make({ ref: 'EXO.20', 'app-key': newKey() })
    await waitFor(() => text(good).includes('6th Commandment'))
  })

  it('missing app-key shows a message and makes no request', async () => {
    const { fn } = mockFetch()
    const el = make({ ref: 'EXO.20' })
    await waitFor(() => text(el).includes('Missing app-key attribute'))
    expect(fn).not.toHaveBeenCalled()
  })

  it('newer ref wins when the older load resolves last', async () => {
    let releaseFirst!: () => void
    const gate = new Promise<void>((r) => (releaseFirst = r))
    const { fn } = mockFetch()
    const base = fn.getMockImplementation()!
    // The first ref's passage fetch is held back.
    let held = false
    fn.mockImplementation(async (input: any, init?: any) => {
      if (/passages\/EXO/.test(String(input)) && !held) {
        held = true
        await gate
      }
      return base(input, init)
    })
    const el = make({ ref: 'EXO.20', 'show-text': '', 'app-key': newKey() })
    await waitFor(() => held)
    el.setAttribute('ref', 'PSA.1')
    await waitFor(() => text(el).includes('The Book of Psalms'))
    releaseFirst()
    await new Promise((r) => setTimeout(r, 30))
    expect(text(el)).toContain('The Book of Psalms')
    expect(text(el)).not.toContain('6th Commandment')
  })

  it('disconnect while loading renders nothing afterwards', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const { fn } = mockFetch()
    const base = fn.getMockImplementation()!
    let started = false
    fn.mockImplementation(async (input: any, init?: any) => {
      if (/\/books/.test(String(input))) {
        started = true
        await gate
      }
      return base(input, init)
    })
    const el = make({ ref: 'EXO.20', 'app-key': newKey() })
    await waitFor(() => started)
    el.remove()
    release()
    await new Promise((r) => setTimeout(r, 30))
    expect(el.shadowRoot!.querySelector('[aria-busy]')).toBeTruthy() // still skeleton
    expect(text(el)).not.toContain('6th Commandment')
  })

  it('card play wires hls to the video URL; fatal error shows Video unavailable', async () => {
    mockFetch()
    hlsMock.instances.length = 0
    ;(window as any).MediaSource = class {}
    const el = make({ ref: 'EXO.20', 'app-key': newKey() })
    await waitFor(settled(el))
    ;(el.shadowRoot!.querySelector('.play') as HTMLElement).click()
    await waitFor(() => hlsMock.instances.length === 1)
    const hls = hlsMock.instances[0]
    expect(hls.loaded).toMatch(/^https:\/\/.*\.m3u8/)
    hls.handlers.hlsError({}, { fatal: false })
    expect(text(el)).not.toContain('Video unavailable')
    hls.handlers.hlsError({}, { fatal: true, details: 'x' })
    expect(text(el)).toContain('Video unavailable')
    expect(hls.destroy).toHaveBeenCalled()
  })

  it('compact double click makes one player; disconnect destroys it', async () => {
    mockFetch()
    hlsMock.instances.length = 0
    ;(window as any).MediaSource = class {}
    const el = make({ ref: 'EXO.20', variant: 'compact', 'app-key': newKey() })
    await waitFor(settled(el))
    const btn = el.shadowRoot!.querySelector('.play') as HTMLButtonElement
    btn.click()
    btn.click()
    await waitFor(() => hlsMock.instances.length >= 1)
    await new Promise((r) => setTimeout(r, 20))
    expect(hlsMock.instances.length).toBe(1)
    expect(el.shadowRoot!.querySelectorAll('video').length).toBe(1)
    el.remove()
    expect(hlsMock.instances[0].destroy).toHaveBeenCalled()
  })

  it('attribution falls back on a non-English element', async () => {
    mockFetch({
      extra: (url) =>
        /\/bibles\/128$/.test(url)
          ? new Response(JSON.stringify({ id: 128, abbreviation: 'NVI-S', copyright: null, promotional_content: null }), { status: 200 })
          : undefined,
    })
    const el = make({ ref: 'EXO.20.13', lang: 'es', 'show-text': '', 'app-key': newKey() })
    await waitFor(settled(el))
    expect(text(el)).toContain('NVI-S · text provided by YouVersion')
  })

  it('renders a hostile title as text, not markup', async () => {
    mockFetch({
      videos: () =>
        new Response(
          JSON.stringify({ data: [{ ...raws[0], title: '<img src=x onerror=alert(1)>' }] }),
          { status: 200 },
        ),
    })
    const el = make({ ref: 'EXO.20', 'app-key': newKey() })
    await waitFor(settled(el))
    expect(text(el)).toContain('<img src=x onerror=alert(1)>')
    expect([...el.shadowRoot!.querySelectorAll('img')].every((i) => i.getAttribute('src') !== 'x')).toBe(true)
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
