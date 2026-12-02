import { createClient, ApiError, RateLimitError, type Client } from '../api/http'
import { loadCatalog } from '../api/catalog'
import { relatedVideos } from '../api/match'
import { parseRef, formatRef, clampForFetch } from '../api/usfm'
import { getBible, getPassage, loadBookNames } from '../api/bibles'
import { BIBLE_BY_LANG, LANGS } from '../api/config'
import type { Lang, Video } from '../api/types'

const LICENSE_URL = 'https://platform.youversion.com/platform/licenses'
const LANG_NAMES: Record<Lang, string> = { en: 'English', es: 'Spanish', pt: 'Portuguese', fr: 'French' }
const VARIANTS = ['card', 'inline', 'compact'] as const
type Variant = (typeof VARIANTS)[number]

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : '')

const CSS = `
:host{display:block;max-width:560px;container-type:inline-size;
  --bg:#fff;--fg:#1c1c1e;--muted:#6b6b72;--line:#e2e2e6;--accent:#2f5fd0;--skel:#ececf0;
  font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--fg)}
@media (prefers-color-scheme:dark){:host{--bg:#1b1b1f;--fg:#ececf0;--muted:#a0a0aa;--line:#34343b;--accent:#8fb0ff;--skel:#2a2a30}}
*{box-sizing:border-box}
.wrap{background:var(--bg);border:1px solid var(--line);border-radius:12px;overflow:hidden}
.media{position:relative;aspect-ratio:16/9;background:#000}
.media img,.media video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;border:0}
.media video{object-fit:contain}
.play{position:absolute;inset:0;width:100%;height:100%;border:0;padding:0;background:transparent;cursor:pointer}
.play span{position:absolute;left:50%;top:50%;width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;
  background:rgba(0,0,0,.6);display:grid;place-items:center}
.play span::after{content:"";margin-left:5px;border-left:20px solid #fff;border-top:12px solid transparent;border-bottom:12px solid transparent}
.play:focus-visible,.btn:focus-visible,a:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.body{padding:12px 16px 14px}
.title{margin:0 0 6px;font-size:1.05rem;font-weight:600}
.chip{display:inline-block;font-size:.8rem;padding:2px 10px;border-radius:999px;border:1px solid var(--line);color:var(--muted)}
.verse{margin:12px 0 0;white-space:pre-wrap;font-family:Georgia,serif}
.attr{margin:6px 0 0;font-size:.75rem;color:var(--muted)}
.credit{margin:10px 0 0;font-size:.7rem;color:var(--muted)}
.row{display:flex;gap:12px;align-items:center;padding:8px;border:1px solid var(--line);border-radius:12px;background:var(--bg)}
.row .thumb{position:relative;flex:0 0 96px;aspect-ratio:16/9;border-radius:8px;overflow:hidden;background:#000}
.row .thumb img{width:100%;height:100%;object-fit:cover;display:block}
.row .thumb .play span{width:28px;height:28px;margin:-14px 0 0 -14px}
.row .thumb .play span::after{margin-left:3px;border-left-width:10px;border-top-width:6px;border-bottom-width:6px}
.row .t{font-weight:600;font-size:.95rem;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.compact-player{margin-top:8px;border-radius:12px;overflow:hidden}
.compact-meta{padding:0 8px}
.compact-meta .credit{margin-top:6px}
.msg{padding:16px;display:flex;flex-direction:column;gap:10px;align-items:flex-start}
.msg p{margin:0}
a{color:var(--accent)}
.btn{font:inherit;padding:6px 14px;border-radius:8px;border:1px solid var(--accent);background:transparent;color:var(--accent);cursor:pointer}
.err{position:absolute;inset:0;display:grid;place-items:center;background:rgba(0,0,0,.8);color:#fff;text-align:center;padding:12px}
.skel{padding:0}
.skel .media{background:var(--skel);animation:pulse 1.2s ease-in-out infinite}
.skel .l{height:14px;border-radius:7px;background:var(--skel);margin:14px 16px;animation:pulse 1.2s ease-in-out infinite}
.skel .l.s{width:40%}
@keyframes pulse{50%{opacity:.5}}
@media (prefers-reduced-motion:reduce){.skel *{animation:none!important}}
@container (max-width:340px){.body{padding:10px 12px}.row .thumb{flex-basis:72px}.play span{transform:scale(.8)}}
`

const hasMse = () => typeof window !== 'undefined' && ('MediaSource' in window || 'ManagedMediaSource' in window)

/**
 * Attach an HLS stream to a <video>. Uses hls.js (lazy) whenever MSE exists and
 * Hls.isSupported(); native HLS only when MSE is absent. Calls onFail on fatal errors.
 */
async function attachStream(video: HTMLVideoElement, src: string, onFail: () => void): Promise<() => void> {
  const canNative = () => video.canPlayType('application/vnd.apple.mpegurl') !== ''
  if (/\.mp4(?:[?#]|$)/i.test(src)) {
    video.src = src
    return () => {}
  }
  if (hasMse()) {
    try {
      const { default: Hls } = await import('hls.js')
      if (Hls.isSupported()) {
        const hls = new Hls()
        hls.on(Hls.Events.ERROR, (_e, data) => {
          if (data.fatal) {
            hls.destroy()
            onFail()
          }
        })
        hls.loadSource(src)
        hls.attachMedia(video)
        return () => hls.destroy()
      }
    } catch {
      onFail()
      return () => {}
    }
  }
  if (canNative()) video.src = src
  else onFail()
  return () => {}
}

export class BpVideoElement extends HTMLElement {
  static observedAttributes = ['ref', 'lang', 'variant', 'show-text', 'app-key']

  private static clients = new Map<string, Client>()
  /** One client (and so one catalog load) per app key, shared by all instances. */
  static clientFor(appKey: string): Client {
    let c = BpVideoElement.clients.get(appKey)
    if (!c) {
      c = createClient({ appKey })
      BpVideoElement.clients.set(appKey, c)
    }
    return c
  }

  private root: ShadowRoot
  private token = 0
  private scheduled = false
  private cleanup: (() => void) | null = null

  constructor() {
    super()
    this.root = this.attachShadow({ mode: 'open' })
  }

  connectedCallback() {
    this.schedule()
  }
  disconnectedCallback() {
    this.token++
    this.stopPlayer()
  }
  attributeChangedCallback() {
    if (this.isConnected) this.schedule()
  }

  private schedule() {
    if (this.scheduled) return
    this.scheduled = true
    queueMicrotask(() => {
      this.scheduled = false
      if (this.isConnected) void this.load()
    })
  }

  private stopPlayer() {
    this.cleanup?.()
    this.cleanup = null
  }

  private get language(): Lang {
    const l = (this.getAttribute('lang') ?? 'en').toLowerCase() as Lang
    return LANGS.includes(l) ? l : 'en'
  }
  private get layout(): Variant {
    const v = this.getAttribute('variant') as Variant
    return VARIANTS.includes(v) ? v : 'card'
  }

  private paint(inner: string) {
    this.stopPlayer()
    this.root.innerHTML = `<style>${CSS}</style>${inner}`
  }

  private message(html: string, retry = false) {
    this.paint(
      `<div class="wrap"><div class="msg" role="status">${html}${retry ? '<button class="btn" data-retry>Retry</button>' : ''}</div></div>`,
    )
    this.root.querySelector('[data-retry]')?.addEventListener('click', () => void this.load())
  }

  private async load(): Promise<void> {
    const mine = ++this.token
    const stale = () => mine !== this.token
    const appKey = (this.getAttribute('app-key') ?? '').trim()
    if (!appKey) return this.message('<p>Missing app-key attribute</p>')
    this.paint(
      `<div class="wrap skel" aria-busy="true" aria-label="Loading video"><div class="media"></div><div class="l"></div><div class="l s"></div></div>`,
    )

    const lang = this.language
    const target = parseRef(this.getAttribute('ref') ?? '')
    if (!target) return this.message('Missing or invalid <code>ref</code> (expected USFM, like JHN.3).')
    const bibleId = BIBLE_BY_LANG[lang]
    const client = BpVideoElement.clientFor(appKey)
    const showText = this.hasAttribute('show-text')

    try {
      const catalog = await loadCatalog(client, lang)
      if (stale()) return
      if (!catalog.length) return this.licenseMessage()

      const hit = relatedVideos(catalog, target).find((m) => m.score >= 2)?.video ?? null

      const [names, passage, bible] = await Promise.all([
        loadBookNames(client, bibleId).catch((): Record<string, string> => ({})),
        showText ? getPassage(client, bibleId, clampForFetch(target)).catch(() => null) : null,
        showText ? getBible(client, bibleId).catch(() => null) : null,
      ])
      if (stale()) return

      const label = formatRef(target, (b) => names[b] ?? b)
      // Bible text never shows without its attribution: need both passage and bible.
      const verse =
        passage && bible
          ? `<p class="verse">${esc(passage.text)}</p><p class="attr">${esc(
              bible.attribution || `${bible.abbreviation} · text provided by YouVersion`,
            )}</p>`
          : ''

      if (!hit) {
        const read = `https://www.bible.com/bible/${bibleId}/${clampForFetch(target)}`
        this.paint(
          `<div class="wrap"><div class="body"><p class="title">No ${esc(LANG_NAMES[lang])} video for this passage yet</p><span class="chip">${esc(label)}</span>${verse}<p class="credit"><a href="${esc(read)}" target="_blank" rel="noopener">Read on Bible.com</a></p></div></div>`,
        )
        return
      }
      this.renderVideo(hit, label, verse)
    } catch (e) {
      if (stale()) return
      if (e instanceof RateLimitError) return this.message('<p>Busy, try again</p>', true)
      if (e instanceof ApiError && e.status === 403) return this.licenseMessage()
      this.message('<p>Something went wrong loading this video.</p>', true)
    }
  }

  private licenseMessage() {
    this.message(
      `<p>This app key needs the BibleProject video license</p><a href="${LICENSE_URL}" target="_blank" rel="noopener">Get a license</a>`,
    )
  }

  private playerHtml(v: Video) {
    return `<div class="media"><video controls playsinline preload="metadata" poster="${esc(safeUrl(v.thumbnail))}"></video></div>`
  }

  private mountPlayer(host: ParentNode, v: Video, autoplay = true) {
    this.stopPlayer()
    const media = host.querySelector<HTMLElement>('.media')!
    const video = media.querySelector('video')!
    let dead = false
    const fail = () => {
      if (dead || media.querySelector('.err')) return
      media.insertAdjacentHTML('beforeend', '<div class="err" role="alert">Video unavailable</div>')
    }
    video.addEventListener('error', () => {
      if (video.getAttribute('src')) fail()
    })
    const token = this.token
    void attachStream(video, v.hls, fail).then((stop) => {
      if (dead || token !== this.token) return stop()
      this.cleanup = () => {
        dead = true
        stop()
      }
    })
    this.cleanup = () => {
      dead = true
    }
    if (autoplay) video.play?.()?.catch?.(() => {})
  }

  private renderVideo(v: Video, label: string, verse: string) {
    const credit = '<p class="credit">Videos © BibleProject</p>'
    const thumb = esc(safeUrl(v.thumbnail))
    const variant = this.layout

    if (variant === 'inline') {
      this.paint(
        `<div class="wrap">${this.playerHtml(v)}<div class="body"><p class="title">${esc(v.title)}</p><span class="chip">${esc(label)}</span>${verse}${credit}</div></div>`,
      )
      this.mountPlayer(this.root, v, false)
      return
    }

    if (variant === 'compact') {
      this.paint(
        `<div class="row"><div class="thumb"><img src="${thumb}" alt="" loading="lazy"><button class="play" aria-label="Play ${esc(v.title)}"><span></span></button></div><div class="t">${esc(v.title)}</div></div><div data-slot></div><div class="compact-meta">${verse}${credit}</div>`,
      )
      const slot = this.root.querySelector<HTMLElement>('[data-slot]')!
      const playBtn = this.root.querySelector<HTMLButtonElement>('.play')!
      playBtn.addEventListener('click', () => {
        if (playBtn.disabled) return
        playBtn.disabled = true
        playBtn.hidden = true
        slot.innerHTML = `<div class="compact-player">${this.playerHtml(v)}</div>`
        this.mountPlayer(slot, v)
      })
      return
    }

    this.paint(
      `<div class="wrap"><div class="media" data-media><img src="${thumb}" alt="" loading="lazy"><button class="play" aria-label="Play ${esc(v.title)}"><span></span></button></div><div class="body"><p class="title">${esc(v.title)}</p><span class="chip">${esc(label)}</span>${verse}${credit}</div></div>`,
    )
    const media = this.root.querySelector<HTMLElement>('[data-media]')!
    this.root.querySelector('.play')!.addEventListener('click', () => {
      const holder = document.createElement('div')
      holder.innerHTML = this.playerHtml(v)
      media.replaceWith(holder.firstElementChild!)
      this.mountPlayer(this.root, v)
    })
  }
}
