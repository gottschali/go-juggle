import { describe, expect, it } from 'vitest'
import { parsePastedPatterns } from './pastedPatterns'

describe('parsePastedPatterns', () => {
  it('reads a notation and the rest of the line as its name', () => {
    expect(parsePastedPatterns('441  Shower \n531\n\t3   Three ball cascade  ')).toEqual([
      { line: 1, notation: '441', name: 'Shower' },
      { line: 2, notation: '531', name: '' },
      { line: 3, notation: '3', name: 'Three ball cascade' },
    ])
  })

  it('skips blank lines and comments, keeping line numbers', () => {
    expect(parsePastedPatterns('# Club patterns\r\n\r\n  \n  # indented comment\n7 Seven')).toEqual(
      [{ line: 5, notation: '7', name: 'Seven' }],
    )
  })

  it('keeps the spaces the grammar allows inside the notation', () => {
    expect(
      parsePastedPatterns('(4, 2x)(2x, 4) Box\n< 3p | 3 > Ultimate\n[3, 3]3 Multiplex'),
    ).toEqual([
      { line: 1, notation: '(4, 2x)(2x, 4)', name: 'Box' },
      { line: 2, notation: '< 3p | 3 >', name: 'Ultimate' },
      { line: 3, notation: '[3, 3]3', name: 'Multiplex' },
    ])
  })

  it('keeps a list of long throws together across spaces by its commas', () => {
    expect(parsePastedPatterns('11, 1, 3 Long\n11 ,1 ,3')).toEqual([
      { line: 1, notation: '11, 1, 3', name: 'Long' },
      { line: 2, notation: '11 ,1 ,3', name: '' },
    ])
  })

  it('ends the notation at a space between plain throws', () => {
    expect(parsePastedPatterns('5 3 1')).toEqual([{ line: 1, notation: '5', name: '3 1' }])
  })

  it('reads nothing from nothing', () => {
    expect(parsePastedPatterns('')).toEqual([])
    expect(parsePastedPatterns('\n# only a comment\n')).toEqual([])
  })

  it('keeps the spaced throws of Prechac notation together', () => {
    expect(parsePastedPatterns('4.5p 3 3 Why not\n3: 4p 3 3 Three\n3 4.5p 3\n5 3 1')).toEqual([
      { line: 1, notation: '4.5p 3 3', name: 'Why not' },
      { line: 2, notation: '3: 4p 3 3', name: 'Three' },
      { line: 3, notation: '3 4.5p 3', name: '' },
      { line: 4, notation: '5', name: '3 1' },
    ])
  })

  it('reads Prechac fractions, and a name of letters as a name', () => {
    expect(parsePastedPatterns('5¹⁄₃p 3 3 Foo\n7/3p2 5/3P1 bad')).toEqual([
      { line: 1, notation: '5¹⁄₃p 3 3', name: 'Foo' },
      { line: 2, notation: '7/3p2 5/3P1', name: 'bad' },
    ])
  })
})
