// Lives in a hardcore run: a failed level costs one and is tried again; with
// none left the run is over and starts again from level 1. A level cleared
// without losing a life on it gives one back, up to the most there can be.

export const MAX_LIVES = 3

export interface Lives {
  left: number
  /** Whether a life was lost on the level being played, which then gives none back. */
  lostOnLevel: boolean
}

/** The lives a hardcore run starts with. */
export const startLives = (): Lives => ({ left: MAX_LIVES, lostOnLevel: false })

/** After a failed attempt: one fewer, and the run is over once none are left. */
export function loseLife(lives: Lives): { lives: Lives; runOver: boolean } {
  const left = lives.left - 1
  return left > 0
    ? { lives: { left, lostOnLevel: true }, runOver: false }
    : { lives: startLives(), runOver: true }
}

/** After a cleared level: one back if none was lost on it, and the next level starts clean. */
export const clearLevel = (lives: Lives): Lives => ({
  left: lives.lostOnLevel ? lives.left : Math.min(MAX_LIVES, lives.left + 1),
  lostOnLevel: false,
})
