/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_YVP_APP_KEY?: string
  readonly VITE_EMBED_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
