import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { embedMiddleware } from '../../vite.serveEmbed'

function mockRes() {
  const headers: Record<string, string> = {}
  let body = ''
  let ended: (() => void) | undefined
  const done = new Promise<void>((r) => (ended = r))
  const res: any = {
    statusCode: 200,
    setHeader: (k: string, v: string) => (headers[k.toLowerCase()] = v),
    write: (c: any) => ((body += String(c)), true),
    end: (c?: any) => {
      if (c) body += String(c)
      ended!()
    },
    on: () => res,
    once: () => res,
    emit: () => true,
  }
  return { res, headers, done, body: () => body }
}

describe('dev-server embed middleware', () => {
  let dir: string
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'embed-'))
    writeFileSync(join(dir, 'bp-video.js'), 'export const x = 1')
    writeFileSync(join(dir, 'hls-AbC_12.js'), 'export const h = 2')
  })
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('serves /bp-video.js from the embed dir as text/javascript', async () => {
    const mw = embedMiddleware(dir)
    const { res, headers, done, body } = mockRes()
    const next = vi.fn()
    mw({ url: '/bp-video.js?v=1', method: 'GET' } as any, res, next)
    await done
    expect(next).not.toHaveBeenCalled()
    expect(headers['content-type']).toBe('text/javascript; charset=utf-8')
    expect(body()).toBe('export const x = 1')
  })

  it('serves hashed hls chunks', async () => {
    const { res, headers, done } = mockRes()
    embedMiddleware(dir)({ url: '/hls-AbC_12.js', method: 'GET' } as any, res, vi.fn())
    await done
    expect(headers['content-type']).toBe('text/javascript; charset=utf-8')
  })

  it('falls through when the file is missing or the path is not an embed file', () => {
    const mw = embedMiddleware(dir)
    for (const url of ['/hls-missing.js', '/', '/src/main.tsx', '/../package.json', '/bp-video.js.map']) {
      const next = vi.fn()
      mw({ url, method: 'GET' } as any, mockRes().res, next)
      expect(next, url).toHaveBeenCalledTimes(1)
    }
  })

  it('falls through when the embed dir does not exist', () => {
    const next = vi.fn()
    embedMiddleware(join(dir, 'nope'))({ url: '/bp-video.js', method: 'GET' } as any, mockRes().res, next)
    expect(next).toHaveBeenCalledTimes(1)
  })
})
