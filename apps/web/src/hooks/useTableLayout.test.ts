import { describe, expect, it } from 'vitest'
import { parseTableLayout, resolveTableLayout } from './useTableLayout'

describe('parseTableLayout', () => {
  it('reads a stored choice', () => {
    expect(parseTableLayout('"cards"')).toBe('cards')
    expect(parseTableLayout('"table"')).toBe('table')
  })

  it('reads no choice from a missing, unknown or malformed value', () => {
    expect(parseTableLayout(undefined)).toBeNull()
    expect(parseTableLayout('"graph"')).toBeNull()
    expect(parseTableLayout('{nope')).toBeNull()
  })
})

describe('resolveTableLayout', () => {
  it('defaults to cards on a phone and a table elsewhere', () => {
    expect(resolveTableLayout(null, true)).toBe('cards')
    expect(resolveTableLayout(null, false)).toBe('table')
  })

  it("follows the user's choice on any screen", () => {
    expect(resolveTableLayout('shared.table', true)).toBe('table')
    expect(resolveTableLayout('cards', false)).toBe('cards')
  })
})
