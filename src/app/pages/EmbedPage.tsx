import { useEffect, useMemo, useRef, useState } from 'react'
import '../../embed' // side effect: defines <bp-video>
import type { Lang } from '../../api/types'
import { LANGS } from '../../api/config'
import { APP_KEY, EMBED_BASE_URL } from '../env'
import { useLang } from '../state/LangContext'
import {
  VARIANTS,
  buildSnippet,
  firstOtherLang,
  nextGoodRef,
  reconcileCompare,
  resolvePassage,
  type Variant,
} from '../embedBuilder'
import './embed.css'

const LANG_NAMES: Record<Lang, string> = { en: 'English', es: 'Español', pt: 'Português', fr: 'Français' }
const LICENSES_URL = 'https://platform.youversion.com/platform/licenses'

interface PreviewProps {
  ref_: string
  lang: Lang
  variant: Variant
  showText: boolean
}

/** Creates a real <bp-video> and syncs attributes (boolean show-text is present/absent). */
function BpVideoPreview({ ref_, lang, variant, showText }: PreviewProps) {
  const host = useRef<HTMLDivElement>(null)
  const el = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const node = document.createElement('bp-video')
    el.current = node
    host.current?.appendChild(node)
    return () => {
      node.remove()
      el.current = null
    }
  }, [])

  useEffect(() => {
    const node = el.current
    if (!node) return
    node.setAttribute('ref', ref_)
    node.setAttribute('lang', lang)
    node.setAttribute('variant', variant)
    if (showText) node.setAttribute('show-text', '')
    else node.removeAttribute('show-text')
    if (APP_KEY) node.setAttribute('app-key', APP_KEY)
    else node.removeAttribute('app-key')
  }, [ref_, lang, variant, showText])

  return <div className="embed-preview__host" ref={host} />
}

export default function EmbedPage() {
  const { lang: appLang } = useLang()
  const [text, setText] = useState('John 3')
  const [ref, setRef] = useState('JHN.3')
  const [lang, setLang] = useState<Lang>(appLang)
  const [compare, setCompare] = useState<Lang>(() => firstOtherLang(appLang))
  const [variant, setVariant] = useState<Variant>('card')
  const [showText, setShowText] = useState(true)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const snippetRef = useRef<HTMLPreElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>()

  const validation = useMemo(() => resolvePassage(text), [text])
  const error = validation.ok ? null : validation.error

  const onPassage = (value: string) => {
    setText(value)
    setRef((last) => nextGoodRef(value, last)) // invalid input keeps the last good preview
  }

  const onLang = (next: Lang) => {
    setLang(next)
    setCompare((c) => reconcileCompare(next, c))
  }

  const snippet = buildSnippet({ ref, lang, variant, showText, baseUrl: EMBED_BASE_URL })

  useEffect(() => () => clearTimeout(timer.current), [])

  const selectSnippet = (): boolean => {
    const pre = snippetRef.current
    if (!pre) return false
    const range = document.createRange()
    range.selectNodeContents(pre)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
    return true
  }

  const onCopy = async () => {
    let ok = false
    try {
      await navigator.clipboard.writeText(snippet)
      ok = true
    } catch {
      // Clipboard API unavailable or denied: select the text and try the legacy path.
      if (selectSnippet()) {
        try {
          ok = document.execCommand('copy')
        } catch {
          ok = false
        }
      }
    }
    clearTimeout(timer.current)
    if (ok) {
      setCopyState('copied')
      timer.current = setTimeout(() => setCopyState('idle'), 2000)
    } else {
      selectSnippet()
      setCopyState('failed')
    }
  }

  return (
    <section className="embed-page">
      <header className="embed-page__head">
        <p className="eyebrow">Embed</p>
        <h1 className="embed-page__title">Add BibleProject videos to any page</h1>
        <p className="embed-page__lede">
          Pick a passage, language and style. The preview below is the real component; copy the snippet when it looks
          right.
        </p>
      </header>

      <div className="embed-controls">
        <div className="field">
          <label htmlFor="embed-passage">Passage</label>
          <input
            id="embed-passage"
            type="text"
            value={text}
            onChange={(e) => onPassage(e.target.value)}
            placeholder="John 3 or JHN.3"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'embed-passage-error' : undefined}
          />
          {error && (
            <p id="embed-passage-error" className="field__error" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="field">
          <label htmlFor="embed-lang">Language</label>
          <select id="embed-lang" value={lang} onChange={(e) => onLang(e.target.value as Lang)}>
            {LANGS.map((l) => (
              <option key={l} value={l}>
                {LANG_NAMES[l]}
              </option>
            ))}
          </select>
        </div>

        <fieldset className="field field--radios">
          <legend>Variant</legend>
          <div className="radios">
            {VARIANTS.map((v) => (
              <label key={v} className="radio">
                <input type="radio" name="embed-variant" value={v} checked={variant === v} onChange={() => setVariant(v)} />
                <span>{v}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <label className="check">
          <input type="checkbox" checked={showText} onChange={(e) => setShowText(e.target.checked)} />
          <span>Show verse text</span>
        </label>
      </div>

      <div className="embed-previews">
        <div className="embed-preview">
          <h2 className="embed-preview__title">Preview · {LANG_NAMES[lang]}</h2>
          <BpVideoPreview ref_={ref} lang={lang} variant={variant} showText={showText} />
        </div>
        <div className="embed-preview">
          <div className="embed-preview__bar">
            <h2 className="embed-preview__title">Same passage, another language</h2>
            <select
              aria-label="Comparison language"
              value={compare}
              onChange={(e) => setCompare(e.target.value as Lang)}
            >
              {LANGS.filter((l) => l !== lang).map((l) => (
                <option key={l} value={l}>
                  {LANG_NAMES[l]}
                </option>
              ))}
            </select>
          </div>
          <BpVideoPreview ref_={ref} lang={compare} variant={variant} showText={showText} />
        </div>
      </div>

      <div className="embed-snippet">
        <div className="embed-snippet__bar">
          <h2 className="embed-preview__title">Your snippet</h2>
          <button type="button" className="btn btn--primary" onClick={onCopy}>
            {copyState === 'copied' ? 'Copied' : 'Copy'}
          </button>
        </div>
        <pre className="embed-snippet__code" ref={snippetRef} data-testid="embed-snippet">
          <code>{snippet}</code>
        </pre>
        <span role="status" className="visually-hidden">
          {copyState === 'copied' ? 'Copied to clipboard' : copyState === 'failed' ? 'Press Ctrl/Cmd+C to copy' : ''}
        </span>
        {copyState === 'failed' && (
          <p className="field__error" aria-hidden="true">
            Press Ctrl/Cmd+C to copy
          </p>
        )}
        <p className="embed-snippet__hint">
          Run <code>npm run build:embed</code> first — the dev server then serves <code>bp-video.js</code> from{' '}
          <code>dist-embed/</code>. To host elsewhere, copy both files in <code>dist-embed/</code> and set{' '}
          <code>VITE_EMBED_BASE_URL</code>.
        </p>
        <p className="embed-snippet__note">
          Each developer account must accept the BibleProject video license before its key returns videos:{' '}
          <a href={LICENSES_URL} target="_blank" rel="noopener">
            {LICENSES_URL}
          </a>
        </p>
      </div>
    </section>
  )
}
