import type { Client } from './http'

interface RawBible {
  id: number
  abbreviation: string
  copyright?: string | null
  promotional_content?: string | null
}
interface RawPassage {
  content: string
  reference: string
}

async function need<T>(p: Promise<T | null>, what: string): Promise<T> {
  const r = await p
  if (r === null) throw new Error(`Empty response for ${what}`)
  return r
}

export async function getBible(client: Client, id: number) {
  const b = await need(client.get<RawBible>(`/bibles/${id}`), `bible ${id}`)
  return { id: b.id, abbreviation: b.abbreviation, attribution: b.copyright ?? b.promotional_content ?? '' }
}

export async function getPassage(client: Client, bibleId: number, usfm: string) {
  const p = await need(
    client.get<RawPassage>(`/bibles/${bibleId}/passages/${usfm}`, { query: { format: 'text' } }),
    `passage ${usfm}`,
  )
  return { reference: p.reference, text: p.content }
}

export async function getChapterHtml(client: Client, bibleId: number, usfm: string): Promise<string> {
  const p = await need(
    client.get<RawPassage>(`/bibles/${bibleId}/passages/${usfm}`, { query: { format: 'html' } }),
    `passage ${usfm}`,
  )
  return p.content
}

export async function loadBookNames(client: Client, bibleId: number): Promise<Record<string, string>> {
  const r = await need(client.get<{ data: { id: string; title: string }[] }>(`/bibles/${bibleId}/books`), `books ${bibleId}`)
  return Object.fromEntries(r.data.map((b) => [b.id, b.title]))
}
