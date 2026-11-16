/** One beat where the clip and the pattern disagree. */
export interface PatternMismatch {
  beat: number
  /** What the pattern has on that beat. */
  expected: number
  /** What the tracker read. 0 when it saw no throw, which is only a mismatch for a throw that flies. */
  seen: number
}

export interface PatternCheck {
  /** Where in the pattern the first beat of the clip falls. */
  rotation: number
  /** Beats where a throw was read, and how many of them the pattern has the same. */
  compared: number
  matched: number
  /** Throws that fly (3 and up) that the pattern has and the tracker did not see. */
  missed: number
  mismatches: PatternMismatch[]
  /** The balls the pattern needs: the average of its values. */
  balls: number
}

/**
 * Compares what the tracker read, a value for every beat from `first` (0 where
 * it saw no throw), with a pattern juggled round and round. The pattern is
 * lined up where it agrees best, since the clip does not start at its first
 * throw. A 0, 1 or 2 in the pattern is not a flight and not seen, so a beat
 * with nothing read is right there; only a 3 or more that was not seen counts as
 * missed.
 */
export function checkPattern(
  values: readonly number[],
  first: number,
  pattern: readonly number[],
): PatternCheck {
  const period = pattern.length
  const balls = pattern.reduce((sum, h) => sum + h, 0) / period
  let best: PatternCheck | undefined
  for (let rotation = 0; rotation < period; rotation++) {
    let compared = 0
    let matched = 0
    let missed = 0
    const mismatches: PatternMismatch[] = []
    values.forEach((seen, k) => {
      const beat = first + k
      const expected = pattern[(((beat + rotation) % period) + period) % period]
      if (seen === 0) {
        if (expected >= 3) {
          missed++
          mismatches.push({ beat, expected, seen })
        }
        return
      }
      compared++
      if (seen === expected) matched++
      else mismatches.push({ beat, expected, seen })
    })
    // Most matches first, then fewest throws missed.
    if (!best || matched - missed > best.matched - best.missed) {
      best = { rotation, compared, matched, missed, mismatches, balls }
    }
  }
  return best as PatternCheck
}
