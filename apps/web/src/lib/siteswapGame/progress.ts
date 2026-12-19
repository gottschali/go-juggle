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

const CLEARED_KEY = 'siteswapGame.clearedLevel'
const HARDCORE_KEY = 'siteswapGame.hardcoreBest'

function loadNumber(key: string, max: number): number {
  try {
    const stored = Number(localStorage.getItem(key))
    return Number.isInteger(stored) && stored >= 0 ? Math.min(stored, max) : 0
  } catch {
    return 0
  }
}

function saveNumber(key: string, value: number) {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    // The record just isn't kept.
  }
}

/** The highest level ever cleared (0 for none). */
export const loadCleared = (levelCount: number): number => loadNumber(CLEARED_KEY, levelCount)

/** Notes a cleared level; true when it is higher than any cleared before. */
export function recordCleared(level: number, levelCount: number): boolean {
  if (level <= loadCleared(levelCount)) return false
  saveNumber(CLEARED_KEY, level)
  return true
}

/** The most levels cleared in a row in one hardcore run (0 for none). */
export const loadHardcoreBest = (levelCount: number): number => loadNumber(HARDCORE_KEY, levelCount)

/** Notes a hardcore run of `levels` cleared; true when it beats the best so far. */
export function recordHardcore(levels: number, levelCount: number): boolean {
  if (levels <= loadHardcoreBest(levelCount)) return false
  saveNumber(HARDCORE_KEY, levels)
  return true
}

/**
 * Takes records from the account into this browser, raising what is kept
 * here where the account's are higher, and returns the records now kept.
 */
export function adoptRecords(
  account: { clearedLevel: number; hardcoreBest: number },
  levelCount: number,
): { clearedLevel: number; hardcoreBest: number } {
  if (account.clearedLevel > 0) {
    recordCleared(account.clearedLevel, levelCount)
    unlockAfter(account.clearedLevel, levelCount)
  }
  recordHardcore(account.hardcoreBest, levelCount)
  return { clearedLevel: loadCleared(levelCount), hardcoreBest: loadHardcoreBest(levelCount) }
}

const LESSONS_KEY = 'siteswapGame.lessonsDone'

/** The lessons before level 1: watching, the first throws, throws on the beat. */
export const LESSONS = 3

/** How many lessons the player has been through; all of them for anyone who has cleared a level. */
export function loadLessons(levelCount: number): number {
  try {
    if (loadCleared(levelCount) > 0) return LESSONS
    const stored = Number(localStorage.getItem(LESSONS_KEY))
    return Number.isInteger(stored) && stored >= 0 ? Math.min(stored, LESSONS) : 0
  } catch {
    return 0
  }
}

export function saveLessons(done: number) {
  try {
    localStorage.setItem(LESSONS_KEY, String(Math.min(done, LESSONS)))
  } catch {
    // The lessons just come again.
  }
}
