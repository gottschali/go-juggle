import { describe, expect, it } from 'vitest'
import { FILLERS, isSprungDirection } from './sprung'

describe('FILLERS', () => {
  it('writes each even throw as a siteswap does, crossing when half of it is odd', () => {
    expect(FILLERS.slice(0, 6).map((f) => f.label)).toEqual(['2x', '4', '6x', '8', 'ax', 'c'])
    expect(FILLERS.at(-1)).toEqual({ value: '24', label: 'o' })
  })
})

describe('isSprungDirection', () => {
  it('desprungs a sync pattern and sprungs an async one', () => {
    expect(isSprungDirection('(8,2x)(2x,4)(6x,2x)*')).toBe('desprung')
    expect(isSprungDirection('423')).toBe('sprung')
  })
})
