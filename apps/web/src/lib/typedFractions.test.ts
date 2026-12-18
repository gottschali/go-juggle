import { describe, expect, it } from 'vitest'
import { fractionBackspace, fractionDigit, type TextEdit } from './typedFractions'

const apply = (text: string, edit: TextEdit | null) =>
  edit && text.slice(0, edit.start) + edit.text + text.slice(edit.end)

describe('fractionDigit', () => {
  it('writes a typed fraction with the fraction slash', () => {
    expect(apply('{2/', fractionDigit('{2/', 3, '3'))).toBe('{²⁄₃')
  })

  it('keeps the value the slash wrote', () => {
    expect(apply('16/', fractionDigit('16/', 3, '3'))).toBe('¹⁶⁄₃')
    expect(apply('3 7/', fractionDigit('3 7/', 4, '3'))).toBe('3 ⁷⁄₃')
  })

  it('goes on with a denominator', () => {
    expect(apply('¹⁄₁', fractionDigit('¹⁄₁', 3, '2'))).toBe('¹⁄₁₂')
    expect(apply('4²⁄', fractionDigit('4²⁄', 3, '5'))).toBe('4²⁄₅')
  })

  it('leaves other digits alone', () => {
    expect(fractionDigit('42', 2, '3')).toBeNull()
    expect(fractionDigit('/', 1, '3')).toBeNull()
    expect(fractionDigit('2/', 2, 'x')).toBeNull()
  })
})

describe('fractionBackspace', () => {
  it('turns the last denominator digit back into the slash', () => {
    expect(apply('{²⁄₃,', fractionBackspace('{²⁄₃,', 4))).toBe('{2/,')
    expect(apply('¹⁶⁄₃', fractionBackspace('¹⁶⁄₃', 4))).toBe('16/')
  })

  it('leaves a longer denominator to plain Backspace', () => {
    expect(fractionBackspace('¹⁄₁₂', 4)).toBeNull()
    expect(fractionBackspace('4²⁄₃', 4)).toBeNull()
    expect(fractionBackspace('42', 2)).toBeNull()
  })
})
