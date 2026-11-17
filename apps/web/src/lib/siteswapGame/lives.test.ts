import { describe, expect, it } from 'vitest'
import { clearLevel, loseLife, MAX_LIVES, startLives } from './lives'

describe('hardcore lives', () => {
  it('start full', () => {
    expect(startLives()).toEqual({ left: MAX_LIVES, lostOnLevel: false })
  })

  it('cost one per failed attempt, and end the run with the last', () => {
    const once = loseLife(startLives())
    expect(once).toEqual({ lives: { left: 2, lostOnLevel: true }, runOver: false })
    const twice = loseLife(once.lives)
    expect(twice.runOver).toBe(false)
    const thrice = loseLife(twice.lives)
    expect(thrice.runOver).toBe(true)
    // The next run starts full.
    expect(thrice.lives).toEqual(startLives())
  })

  it('come back one at a time for a level cleared without a mistake', () => {
    let lives = loseLife(loseLife(startLives()).lives).lives
    expect(lives.left).toBe(1)
    // Cleared after the mistakes on it: nothing back.
    lives = clearLevel(lives)
    expect(lives).toEqual({ left: 1, lostOnLevel: false })
    // Cleared clean: one back.
    lives = clearLevel(lives)
    expect(lives.left).toBe(2)
  })

  it('never go above the start', () => {
    expect(clearLevel(startLives()).left).toBe(MAX_LIVES)
  })
})
