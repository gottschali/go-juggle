import { describe, expect, it } from 'vitest'
import { tagSide } from './tagColor'

describe('tagSide', () => {
  it('recognises the built-in left and right tags only', () => {
    expect(tagSide({ name: 'left', isFixed: true })).toBe('left')
    expect(tagSide({ name: 'right', isFixed: true })).toBe('right')
    expect(tagSide({ name: 'left', isFixed: false })).toBeNull()
    expect(tagSide({ name: 'warmup', isFixed: true })).toBeNull()
  })
})
