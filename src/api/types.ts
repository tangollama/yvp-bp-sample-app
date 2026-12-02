export type Lang = 'en' | 'es' | 'pt' | 'fr'

export interface ParsedRef {
  book: string
  chapterStart?: number
  verseStart?: number
  chapterEnd?: number
  verseEnd?: number
}

export interface RawSource {
  url: string
  format: string
}

/** Video object as returned by GET /v1/videos (fields may be null). */
export interface RawVideo {
  id: string
  organization_id?: string
  title?: string | null
  description?: string | null
  passage_ids?: string[] | null
  language_tag?: string
  runtime?: number | null
  orientation?: string
  thumbnail?: { url: string; width?: number; height?: number } | null
  playback_sources?: RawSource[] | null
  playback_preview_sources?: RawSource[] | null
  share_url?: string | null
}

export interface Video {
  key: string
  title: string
  description: string
  passages: ParsedRef[]
  rawPassages: string[]
  runtime: number
  thumbnail: string
  hls: string
  preview?: string
  shareUrl: string
  lang: Lang
}
