// Which levels the player has unlocked, kept in this browser. Level 1 is
// always open; finishing a level opens the next. Storage can be missing or
// refuse (a private window), so every access is guarded and the game just
// starts from level 1.

const KEY = 'siteswapGame.unlockedLevel'

export function loadUnlockedLevel(levelCount: number): number {
  try {
    const stored = Number(localStorage.getItem(KEY))
    return Number.isInteger(stored) && stored >= 1 ? Math.min(stored, levelCount) : 1
  } catch {
    return 1
  }
}

/** Opens the level after `completed`, never closing one that was already open. */
export function unlockAfter(completed: number, levelCount: number): number {
  const unlocked = Math.max(loadUnlockedLevel(levelCount), Math.min(completed + 1, levelCount))
  try {
    localStorage.setItem(KEY, String(unlocked))
  } catch {
    // The progress just isn't kept.
  }
  return unlocked
}
