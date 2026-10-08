/** What a catches field's text stands for. */
export interface ParsedCatches {
  /** The catches, '' for nothing (yet) or something unreadable. */
  value: number | ''
  /** How many rounds were typed, when the count was given in rounds. */
  rounds?: number
  error?: string
}

/**
 * Reads a catch count typed as catches ("36") or as rounds of the
 * pattern ("12r", one round being catchesPerRound catches, e.g. 3 for
 * 531), so nobody has to multiply in their head mid-practice. Rounds need
 * a pattern to count them in: without catchesPerRound, "12r" is an error.
 */
export function parseCatches(text: string, catchesPerRound?: number | null): ParsedCatches {
  const t = text.trim().toLowerCase()
  if (t === '') return { value: '' }
  const plain = /^\d+$/.exec(t)
  if (plain) return { value: Number(t) }
  const rounds = /^(\d+)\s*r$/.exec(t)
  if (rounds) {
    if (!catchesPerRound) return { value: '', error: 'Rounds need a trick with a siteswap' }
    const n = Number(rounds[1])
    return { value: n * catchesPerRound, rounds: n }
  }
  return { value: '', error: catchesPerRound ? 'A number, or rounds like 12r' : 'A number' }
}
