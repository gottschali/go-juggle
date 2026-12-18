// The pass table of a passing pattern: what each juggler throws on each
// beat, a self or a pass and to whom, read off its juggler rows (ADR 0013).
// Not the passing interface (passingInterface.ts), which says what lands on
// one juggler's beats, for a vanilla pattern juggled four handed.

/** One beat of a juggler: a self, a pass to the juggler named, or an empty hand. */
export type PassCell = { kind: 'self' } | { kind: 'pass'; to: string } | { kind: 'empty' }

export interface PassTableRow {
  /** The juggler's letter, A first. */
  juggler: string
  cells: PassCell[]
}

/** Names juggler j as passers do: A for the first. */
export const jugglerLetter = (j: number) => String.fromCharCode(65 + j)

/**
 * The pass table of juggler rows as the analysis writes them (`rows`): a
 * throw ending in a juggler's letter is a pass to them, 0 an empty hand,
 * any other a self.
 */
export function passTable(rows: readonly (readonly string[])[]): PassTableRow[] {
  return rows.map((row, j) => ({
    juggler: jugglerLetter(j),
    cells: row.map((th): PassCell => {
      const to = /[A-J]$/.exec(th)?.[0]
      if (to) return { kind: 'pass', to }
      return th === '0' ? { kind: 'empty' } : { kind: 'self' }
    }),
  }))
}
