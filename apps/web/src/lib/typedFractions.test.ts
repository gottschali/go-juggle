import { describe, expect, it } from 'vitest'
import { fractionBackspace, fractionDigit, type TextEdit } from './typedFractions'

const apply = (text: string, edit: TextEdit | null) =>
  edit && text.slice(0, edit.start) + edit.text + text.slice(edit.end)

describe('fractionDigit', () => {
  it('writes a typed fraction with the fraction slash', () => {
    expect(apply('{2/', fractionDigit('{2/', 3, '3'))).toBe('{²⁄₃')
  })

  it('takes one digit before the slash as the numerator', () => {
    expect(apply('42/', fractionDigit('42/', 3, '3'))).toBe('4²⁄₃')
  })

  it('goes on with a denominator', () => {
    expect(apply('¹⁄₁', fractionDigit('¹⁄₁', 3, '2'))).toBe('¹⁄₁₂')
  })

  it('leaves other digits alone', () => {
    expect(fractionDigit('42', 2, '3')).toBeNull()
    expect(fractionDigit('/', 1, '3')).toBeNull()
    expect(fractionDigit('2/', 2, 'x')).toBeNull()
  })
})

describe('fractionBackspace', () => {
  it('turns the last denominator digit back into the slash', () => {
    expect(apply('4²⁄₃,', fractionBackspace('4²⁄₃,', 4))).toBe('42/,')
    expect(apply('¹²⁄₅', fractionBackspace('¹²⁄₅', 4))).toBe('12/')
  })

  it('leaves a longer denominator to plain Backspace', () => {
    expect(fractionBackspace('¹⁄₁₂', 4)).toBeNull()
    expect(fractionBackspace('42', 2)).toBeNull()
  })
})
