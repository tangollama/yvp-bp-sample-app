export type Lang = 'en' | 'es' | 'pt' | 'fr'

export interface ParsedRef {
  book: string
  chapterStart?: number
  verseStart?: number
  chapterEnd?: number
  verseEnd?: number
}
