import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import type { Lang } from '../../api/types'
import { LANGS } from '../../api/config'
import { useLang } from '../state/LangContext'

const LANG_LABELS: Record<Lang, string> = {
  en: 'English',
  es: 'Español',
  pt: 'Português',
  fr: 'Français',
}

const DEFAULT_REF = 'GEN.1'

/** The passage the user is on, so Read and Feed keep their place when switching. */
function currentRef(pathname: string): string {
  const m = /^\/(?:read|feed)\/([^/]+)/.exec(pathname)
  return m ? decodeURIComponent(m[1]) : DEFAULT_REF
}

export default function TopBar() {
  const { lang, setLang, bible } = useLang()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const urlQuery = pathname === '/search' ? (params.get('q') ?? '') : ''
  const [query, setQuery] = useState(urlQuery)
  const ref = currentRef(pathname)

  useEffect(() => setQuery(urlQuery), [urlQuery])

  function submit(e: FormEvent) {
    e.preventDefault()
    const q = query.trim()
    if (q) navigate(`/search?q=${encodeURIComponent(q)}`)
  }

  return (
    <header className="topbar">
      <div className="topbar__inner">
        <Link to="/" className="brand" aria-label="Scripture + Video, sample app, home">
          <span className="brand__mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <path d="M9 7.5v9l7.5-4.5z" fill="currentColor" />
            </svg>
          </span>
          <span className="brand__name">Scripture + Video</span>
          <span className="brand__tag">sample app</span>
        </Link>

        <nav className="nav" aria-label="Main">
          {[
            { to: `/read/${ref}`, label: 'Read', prefix: '/read' },
            { to: `/feed/${ref}`, label: 'Feed', prefix: '/feed' },
            { to: '/embed', label: 'Embed', prefix: '/embed' },
          ].map(({ to, label, prefix }) => {
            const active = pathname.startsWith(prefix)
            return (
              <Link key={prefix} to={to} className={active ? 'nav__link active' : 'nav__link'} aria-current={active ? 'page' : undefined}>
                {label}
              </Link>
            )
          })}
        </nav>

        <form className="search" role="search" onSubmit={submit}>
          <svg className="search__icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M16 16l4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            className="search__input"
            placeholder="Search “John 3” or “forgiveness”"
            aria-label="Search passages and videos"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            enterKeyHint="search"
          />
        </form>

        <div className="version">
          <span className="version__bible" aria-live="polite" title="Bible version">
            {bible?.abbreviation ?? '…'}
          </span>
          <label className="visually-hidden" htmlFor="lang-select">
            Language
          </label>
          <select
            id="lang-select"
            className="version__lang"
            value={lang}
            onChange={(e) => setLang(e.target.value as Lang)}
          >
            {LANGS.map((l) => (
              <option key={l} value={l}>
                {LANG_LABELS[l]}
              </option>
            ))}
          </select>
        </div>
      </div>
    </header>
  )
}
