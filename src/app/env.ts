// App-only environment access. Nothing under src/api/ may read import.meta.env:
// the standalone embed bundle imports src/api and must never contain the key.
export const APP_KEY = (import.meta.env.VITE_YVP_APP_KEY as string | undefined) || undefined
export const EMBED_BASE_URL = (import.meta.env.VITE_EMBED_BASE_URL as string | undefined) || undefined
