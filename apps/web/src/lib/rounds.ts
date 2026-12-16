import i18next from 'i18next'
/** What a catches field's text stands for. */
export interface ParsedCatches {
  /** The catches, '' for nothing (yet) or something unreadable. */
  value: number | ''
  /** How many rounds were typed, when the count was given in rounds. */
  rounds?: number
  /**
   * A duration typed into the catches field ("90s", "1m 30s"), in seconds:
   * the run was timed, not counted, and the field should switch to it.
   */
  seconds?: number
  error?: string
}

/**
 * Reads a catch count typed as catches ("36") or as rounds of the
 * pattern ("12r", one round being catchesPerRound catches, e.g. 3 for
 * 531), so nobody has to multiply in their head mid-practice. Rounds need
 * a pattern to count them in: without catchesPerRound, "12r" is an error.
 * A time ending in "s" ("90s", "1m30s") is no catch count: it comes back
 * as seconds, for the field to switch to a duration.
 */
export function parseCatches(text: string, catchesPerRound?: number | null): ParsedCatches {
  const t = text.trim().toLowerCase()
  if (t === '') return { value: '' }
  const plain = /^\d+$/.exec(t)
  if (plain) return { value: Number(t) }
  const rounds = /^(\d+)\s*r$/.exec(t)
  if (rounds) {
    if (!catchesPerRound)
      return {
        value: '',
        error: i18next.t(
          'shared.roundsNeedATrickWithASiteswap',
          'Rounds need a trick with a siteswap',
        ),
      }
    const n = Number(rounds[1])
    return { value: n * catchesPerRound, rounds: n }
  }
  const time = /^(?:(\d+)\s*m\s*)?(\d+)\s*s$/.exec(t)
  if (time) return { value: '', seconds: Number(time[1] ?? 0) * 60 + Number(time[2]) }
  return {
    value: '',
    error: catchesPerRound
      ? i18next.t('shared.aNumberOrRoundsLike12r', 'A number, or rounds like 12r')
      : i18next.t('shared.aNumber', 'A number'),
  }
}
