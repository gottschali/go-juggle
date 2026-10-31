import { describe, expect, it } from 'vitest'
import { badgeCount } from './appBadge'

describe('badgeCount', () => {
  it('is the number of tricks due, whatever the practice reminder says', () => {
    expect(badgeCount({ signedIn: true, due: 3, practiceDue: true })).toBe(3)
    expect(badgeCount({ signedIn: true, due: 3, practiceDue: null })).toBe(3)
  })

  it('is 1 on a day that still wants practice, with nothing due', () => {
    expect(badgeCount({ signedIn: true, due: 0, practiceDue: true })).toBe(1)
    expect(badgeCount({ signedIn: true, due: 0, practiceDue: false })).toBe(0)
  })

  it('clears signed out', () => {
    expect(badgeCount({ signedIn: false, due: null, practiceDue: null })).toBe(0)
  })

  it('is unknown while what it depends on is', () => {
    expect(badgeCount({ signedIn: null, due: null, practiceDue: null })).toBeNull()
    expect(badgeCount({ signedIn: true, due: null, practiceDue: true })).toBeNull()
    expect(badgeCount({ signedIn: true, due: 0, practiceDue: null })).toBeNull()
  })
})
