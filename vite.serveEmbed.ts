import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'

// Only the embed's own files: the entry and its lazily loaded hls.js chunk.
const EMBED_FILE = /^\/(bp-video\.js|hls-[\w-]+\.js)$/

/**
 * Connect middleware that serves `bp-video.js` and `hls-*.js` from `dir`
 * at the dev origin root when they exist, and falls through otherwise
 * (so the SPA fallback still handles every other path).
 */
export function embedMiddleware(dir: string) {
  return (req: IncomingMessage, res: ServerResponse, next: () => void): void => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()
    const pathname = (req.url ?? '').split('?')[0]
    const m = EMBED_FILE.exec(pathname)
    if (!m) return next()
    const file = join(dir, m[1])
    let body: Buffer
    try {
      if (!statSync(file).isFile()) return next()
      body = readFileSync(file)
    } catch {
      return next()
    }
    res.statusCode = 200
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache')
    // Partner test pages on another origin load this as a module script (needs CORS).
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.end(req.method === 'HEAD' ? undefined : body)
  }
}

/** Dev-server plugin: serve a built `dist-embed/` at the dev origin root. */
export function serveEmbed(dir = fileURLToPath(new URL('./dist-embed', import.meta.url))): Plugin {
  return {
    name: 'serve-dist-embed',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(embedMiddleware(dir))
    },
  }
}
