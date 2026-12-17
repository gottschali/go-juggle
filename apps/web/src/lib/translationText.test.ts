import { describe, expect, it } from 'vitest'
import { failedText, listParts, withColon } from './translationText'

describe('failedText', () => {
  it('names what failed', () => {
    expect(failedText('save', 'the trick')).toBe('Could not save the trick')
  })

  it('reads without an object', () => {
    expect(failedText('delete')).toBe('Could not delete')
  })
})

describe('listParts', () => {
  it('leaves out the empty parts', () => {
    expect(listParts(['3 logs', false, '2 sessions', null])).toBe('3 logs, 2 sessions')
  })
})

describe('withColon', () => {
  it('puts the colon after the label', () => {
    expect(withColon('Record')).toBe('Record:')
  })
})
