import type { Lang } from '../api/types'
import { LANGS } from '../api/config'
import { parseHumanRef, parseRef, toUsfm } from '../api/usfm'

export type Variant = 'card' | 'inline' | 'compact'
export const VARIANTS: Variant[] = ['card', 'inline', 'compact']
export const DEFAULT_EMBED_BASE_URL = 'http://localhost:5173'

export interface SnippetOptions {
  ref: string
  lang: Lang
  variant: Variant
  showText: boolean
  baseUrl?: string
}

/** The copyable snippet. Always uses the YOUR_APP_KEY placeholder, never a real key. */
export function buildSnippet({ ref, lang, variant, showText, baseUrl }: SnippetOptions): string {
  const base = (baseUrl || DEFAULT_EMBED_BASE_URL).replace(/\/+$/, '')
  return [
    `<script type="module" src="${base}/bp-video.js"></script>`,
    `<bp-video ref="${ref}" lang="${lang}" variant="${variant}"${showText ? ' show-text' : ''} app-key="YOUR_APP_KEY"></bp-video>`,
  ].join('\n')
}

/** First language that is not `lang`. */
export function firstOtherLang(lang: Lang): Lang {
  return LANGS.find((l) => l !== lang) ?? lang
}

/** Keep the comparison language different from the chosen one. */
export function reconcileCompare(lang: Lang, compare: Lang): Lang {
  return compare === lang ? firstOtherLang(lang) : compare
}

export type PassageResult = { ok: true; usfm: string } | { ok: false; error: string }

/** Accepts "John 3", "1 cor 13:4-5" or USFM ("JHN.3"). */
export function resolvePassage(input: string): PassageResult {
  const text = input.trim()
  if (!text) return { ok: false, error: 'Enter a passage, like John 3 or JHN.3.' }
  const parsed = parseRef(text.toUpperCase()) ?? parseHumanRef(text)
  if (!parsed) return { ok: false, error: `"${text}" isn't a passage we recognise. Try John 3 or 1 Cor 13:4-5.` }
  return { ok: true, usfm: toUsfm(parsed) }
}

/** Next committed ref: the new one when valid, otherwise the last good one. */
export function nextGoodRef(input: string, lastGood: string): string {
  const r = resolvePassage(input)
  return r.ok ? r.usfm : lastGood
}
