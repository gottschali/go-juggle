import { describe, expect, it } from 'vitest'
import { passTable } from './passTable'

describe('passTable', () => {
  it('reads the 3-count', () => {
    expect(
      passTable([
        ['3B', '3', '3'],
        ['3A', '3', '3'],
      ]),
    ).toEqual([
      { juggler: 'A', cells: [{ kind: 'pass', to: 'B' }, { kind: 'self' }, { kind: 'self' }] },
      { juggler: 'B', cells: [{ kind: 'pass', to: 'A' }, { kind: 'self' }, { kind: 'self' }] },
    ])
  })

  it('tells an empty hand from a self', () => {
    const [a] = passTable([
      ['4B', '0'],
      ['4A', '0'],
    ])
    expect(a.cells).toEqual([{ kind: 'pass', to: 'B' }, { kind: 'empty' }])
  })
})
