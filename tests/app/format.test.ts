import { describe, expect, it } from 'vitest'
import { formatRuntime, mergePassages } from '../../src/app/format'
import { parseRef } from '../../src/api/usfm'
import type { ParsedRef } from '../../src/api/types'

const refs = (...ids: string[]) => ids.map((id) => parseRef(id) as ParsedRef)

describe('formatRuntime', () => {
  it('formats seconds as m:ss', () => {
    expect(formatRuntime(222)).toBe('3:42')
    expect(formatRuntime(65)).toBe('1:05')
    expect(formatRuntime(5)).toBe('0:05')
  })
  it('formats hours as h:mm:ss', () => {
    expect(formatRuntime(3725)).toBe('1:02:05')
  })
  it('returns empty for zero or invalid', () => {
    expect(formatRuntime(0)).toBe('')
    expect(formatRuntime(Number.NaN)).toBe('')
  })
})

describe('mergePassages', () => {
  it('merges consecutive single verses in one chapter into a range', () => {
    expect(mergePassages(refs('NUM.35.6', 'NUM.35.7', 'NUM.35.8'))).toEqual(refs('NUM.35.6-8'))
  })
  it('keeps gaps, other chapters and other books separate, in first-seen order', () => {
    expect(mergePassages(refs('EXO.20.13', 'NUM.35.6', 'NUM.35.7', 'NUM.35.9', 'NUM.36.1'))).toEqual(
      refs('EXO.20.13', 'NUM.35.6-7', 'NUM.35.9', 'NUM.36.1'),
    )
  })
  it('absorbs overlapping verse ranges and drops exact duplicates', () => {
    expect(mergePassages(refs('GEN.1.1-3', 'GEN.1.2-5', 'GEN.1.1-3'))).toEqual(refs('GEN.1.1-5'))
  })
  it('leaves chapter, book and cross-chapter refs as they are', () => {
    expect(mergePassages(refs('PSA', 'GEN.1', 'JHN.3.16-4.2'))).toEqual(refs('PSA', 'GEN.1', 'JHN.3.16-4.2'))
  })
  it('does not mutate its input', () => {
    const input = refs('NUM.35.6', 'NUM.35.7')
    const copy = structuredClone(input)
    mergePassages(input)
    expect(input).toEqual(copy)
  })
})
