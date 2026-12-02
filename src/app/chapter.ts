import { BOOKS } from '../api/books'
import type { ParsedRef } from '../api/types'
import type { relatedVideos } from '../api/match'

export interface Chapter {
  book: string
  chapter: number
}

/** Previous/next chapter in Protestant-66 order, crossing book boundaries. Null at the ends. */
export function adjacentChapter(cur: Chapter, dir: -1 | 1): Chapter | null {
  const i = BOOKS.findIndex((b) => b.id === cur.book)
  if (i < 0) return null
  const next = cur.chapter + dir
  if (next >= 1 && next <= BOOKS[i].chapters) return { book: cur.book, chapter: next }
  const j = i + dir
  if (j < 0 || j >= BOOKS.length) return null
  return { book: BOOKS[j].id, chapter: dir === 1 ? 1 : BOOKS[j].chapters }
}

/** The chapter a ref points at (whole book -> chapter 1). */
export function chapterOf(r: ParsedRef): Chapter {
  return { book: r.book, chapter: r.chapterStart ?? 1 }
}

/** Chapter number clamped to 1..the book's chapter count (unknown books pass through). */
export function clampChapter(book: string, chapter: number): number {
  const max = BOOKS.find((b) => b.id === book)?.chapters
  if (max === undefined) return chapter
  return Math.min(Math.max(chapter, 1), max)
}

/**
 * Mark the text after each `.yv-v[v]` marker from `start` to `end` with `yv-hit`.
 * `end` is capped at the highest marker in `root`, so a crafted range like
 * `1-999999999` stays bounded by the chapter. Returns the start marker, or null.
 */
export function highlightVerses(root: ParentNode, start: number, end: number): HTMLElement | null {
  const marker = root.querySelector<HTMLElement>(`.yv-v[v="${start}"]`)
  if (!marker) return null
  let last = start
  root.querySelectorAll('.yv-v[v]').forEach((m) => {
    const n = parseInt(m.getAttribute('v') ?? '', 10)
    if (Number.isFinite(n) && n > last) last = n
  })
  const stop = Math.min(end, last)
  for (let v = start; v <= stop; v++) {
    root.querySelector(`.yv-v[v="${v}"]`)?.nextElementSibling?.classList.add('yv-hit')
  }
  return marker
}

type Related = ReturnType<typeof relatedVideos>

/**
 * Rail list: score >= 2 first; top up with score-1 results when fewer than
 * `minGood` strong matches; never more than `cap`. Input must be sorted by score desc.
 */
export function pickRailItems(items: Related, minGood = 6, cap = 24): Related {
  const strong = items.filter((i) => i.score >= 2)
  const weak = items.filter((i) => i.score < 2)
  const out = strong.length >= minGood ? strong : [...strong, ...weak.slice(0, minGood - strong.length)]
  return out.slice(0, cap)
}

const ALLOWED_TAGS = new Set(
  'div span p br em strong i b sup sub small h1 h2 h3 h4 h5 h6 blockquote ul ol li table thead tbody tr td th'.split(' '),
)
const ALLOWED_ATTRS = new Set(['class', 'v', 'id', 'data-usfm'])
const DROP_WITH_CONTENT = new Set(['script', 'style', 'svg', 'math', 'iframe', 'object', 'embed', 'template', 'noscript'])

function clean(parent: Node) {
  for (const node of [...parent.childNodes]) {
    if (node.nodeType === Node.TEXT_NODE) continue
    if (node.nodeType !== Node.ELEMENT_NODE) {
      node.parentNode?.removeChild(node)
      continue
    }
    const el = node as Element
    const tag = el.tagName.toLowerCase()
    if (DROP_WITH_CONTENT.has(tag)) {
      el.remove()
      continue
    }
    clean(el)
    if (!ALLOWED_TAGS.has(tag)) {
      el.replaceWith(...el.childNodes)
      continue
    }
    for (const attr of [...el.attributes]) {
      if (!ALLOWED_ATTRS.has(attr.name.toLowerCase())) el.removeAttribute(attr.name)
    }
  }
}

/**
 * Allowlist sanitizer for publisher HTML: unknown elements are unwrapped, script-like ones dropped
 * with content, and only class/v/id/data-usfm attributes survive (no href, src or style).
 */
export function sanitizeHtml(html: string): string {
  const tpl = document.createElement('template')
  tpl.innerHTML = html
  clean(tpl.content)
  return tpl.innerHTML
}
