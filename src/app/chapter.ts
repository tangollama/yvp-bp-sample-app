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

const DROP_TAGS = 'script,style,iframe,object,embed,link,meta,base,form'

/** Defensive sanitizer for trusted publisher HTML: strips script-ish elements, on* handlers and javascript: URLs. */
export function sanitizeHtml(html: string): string {
  const tpl = document.createElement('template')
  tpl.innerHTML = html
  tpl.content.querySelectorAll(DROP_TAGS).forEach((el) => el.remove())
  tpl.content.querySelectorAll('*').forEach((el) => {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase()
      const val = attr.value.replace(/[\s\u0000-\u001f]/g, '').toLowerCase()
      if (name.startsWith('on') || ((name === 'href' || name === 'src' || name === 'xlink:href') && /^(javascript|data):/.test(val))) {
        el.removeAttribute(attr.name)
      }
    }
  })
  return tpl.innerHTML
}
