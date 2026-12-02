import type { Lang } from './types'

export const API_BASE = 'https://api.youversion.com/v1'
export const APP_KEY_HEADER = 'X-YVP-App-Key'
export const APP_KEY: string | undefined = import.meta.env.VITE_YVP_APP_KEY

export const BP_ORG_ID = '6a4552c4-96eb-4df9-aa89-b2cae8db310d'

export const LANGS: Lang[] = ['en', 'es', 'pt', 'fr']

export const BIBLE_BY_LANG: Record<Lang, number> = {
  en: 3034, // BSB
  es: 128, // NVI-S
  pt: 129,
  fr: 93, // LSG
}

export const CATALOG_TTL_MS = 12 * 60 * 60 * 1000
