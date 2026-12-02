import { describe, it, expect, vi } from 'vitest'
import { getBible, getPassage, getChapterHtml, loadBookNames } from '../../src/api/bibles'
import type { Client } from '../../src/api/http'

const mk = (resp: any) => ({ get: vi.fn(async () => resp) }) as unknown as Client & { get: ReturnType<typeof vi.fn> }

describe('bibles', () => {
  it('getBible uses copyright', async () => {
    const c = mk({ id: 3034, abbreviation: 'BSB', copyright: 'C', promotional_content: 'P' })
    expect(await getBible(c, 3034)).toEqual({ id: 3034, abbreviation: 'BSB', attribution: 'C' })
    expect(c.get.mock.calls[0][0]).toBe('/bibles/3034')
  })
  it('getBible falls back to promotional_content, then empty', async () => {
    expect((await getBible(mk({ id: 1, abbreviation: 'X', copyright: null, promotional_content: 'P' }), 1)).attribution).toBe('P')
    expect((await getBible(mk({ id: 1, abbreviation: 'X', copyright: null, promotional_content: null }), 1)).attribution).toBe('')
  })
  it('getPassage requests text', async () => {
    const c = mk({ id: 'x', content: 'In the beginning', reference: 'Genesis 1:1' })
    expect(await getPassage(c, 3034, 'GEN.1.1')).toEqual({ reference: 'Genesis 1:1', text: 'In the beginning' })
    expect(c.get).toHaveBeenCalledWith('/bibles/3034/passages/GEN.1.1', { query: { format: 'text' } })
  })
  it('getChapterHtml requests html', async () => {
    const c = mk({ id: 'x', content: '<p>hi</p>', reference: 'Genesis 1' })
    expect(await getChapterHtml(c, 3034, 'GEN.1')).toBe('<p>hi</p>')
    expect(c.get).toHaveBeenCalledWith('/bibles/3034/passages/GEN.1', { query: { format: 'html' } })
  })
  it('loadBookNames maps id to title', async () => {
    const c = mk({ data: [{ id: 'GEN', title: 'Genesis' }, { id: 'EXO', title: 'Exodus' }] })
    expect(await loadBookNames(c, 3034)).toEqual({ GEN: 'Genesis', EXO: 'Exodus' })
  })
})
