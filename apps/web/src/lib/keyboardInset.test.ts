import { describe, expect, it } from 'vitest'
import { keyboardInset } from './keyboardInset'

describe('keyboardInset', () => {
  it('is 0 with no keyboard', () => {
    expect(keyboardInset(800, 800, 0)).toBe(0)
  })
  it('is the covered height when only the visual viewport shrank (iOS)', () => {
    expect(keyboardInset(800, 480, 0)).toBe(320)
  })
  it('discounts how far the visual viewport has panned down', () => {
    expect(keyboardInset(800, 480, 100)).toBe(220)
  })
  it('is 0 when the layout viewport shrank too (Android resizes-content)', () => {
    expect(keyboardInset(480, 480, 0)).toBe(0)
  })
  it('is never negative', () => {
    expect(keyboardInset(800, 700, 200)).toBe(0)
  })
})
