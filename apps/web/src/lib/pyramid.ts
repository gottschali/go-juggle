// Pyramid practice (#556): many short runs at the base, fewer and longer
// ones above, one long run at the top. This module is the pure part: the
// generator that lays the rows out from a best, and the reading of a run's
// attempts (which row is next, how accurate a row was, what the coach says).
// The rows go bottom first: rows[0] is the base, the last row the top.

/** One row of a pyramid: a run of `catches`, done `reps` times. */
export interface PyramidRow {
  catches: number
  reps: number
}

/**
 * An entry's pyramid settings, all optional: what is left out takes its
 * default (pyramidDefaults). Only the expert settings are stored; the props
 * and the best come from the trick and its logs.
 */
export interface PyramidSettings {
  /** The base row's run, as a percentage of the best (0 to 50); 0 starts at one catch per prop. */
  startPercent?: number
  /** How far the top row goes past the best, in percent; negative after the coach lowered it. */
  improvementPercent?: number
  /** The share of a row's reps to make, in percent (50 to 100), below which the coach suggests lowering. */
  targetAccuracy?: number
  /** Round every row to a whole number of rounds of the props. */
  roundToProps?: boolean
  /** A drop restarts the row instead of counting as a missed rep. */
  strictDrops?: boolean
}

export const pyramidDefaults: Required<PyramidSettings> = {
  startPercent: 10,
  improvementPercent: 0,
  targetAccuracy: 80,
  roundToProps: false,
  strictDrops: false,
}

/** The settings with every default filled in. */
export const pyramidSettings = (
  s: PyramidSettings | null | undefined,
): Required<PyramidSettings> => ({
  ...pyramidDefaults,
  ...Object.fromEntries(Object.entries(s ?? {}).filter(([, v]) => v !== undefined && v !== null)),
})

/** How the expert settings may range. */
export const pyramidLimits = {
  startPercent: { min: 0, max: 50 },
  improvementPercent: { min: -50, max: 100 },
  targetAccuracy: { min: 50, max: 100 },
} as const

/** Reps per row, base first: the top row is one run. */
export const pyramidReps = [10, 7, 5, 3, 1] as const

/**
 * Lays out a pyramid for a trick on `props` props and a best of `best`
 * catches: the top row's run is the target (the best, raised by the
 * improvement), the base row's a share of the best, and the rows between
 * grow geometrically from one to the other. Every row is at least one catch
 * per prop. A working draft of the spacing (Juggling Edge's generator spaces
 * the rows differently); kept geometric until it is tuned.
 */
export function generatePyramid(
  props: number,
  best: number,
  settings: PyramidSettings = {},
): PyramidRow[] {
  const { startPercent, improvementPercent, roundToProps } = pyramidSettings(settings)
  const p = Math.max(1, Math.round(props))
  const target = Math.max(p, Math.round(best * (1 + improvementPercent / 100)))
  let base = Math.max(p, Math.round((best * startPercent) / 100))
  if (base >= target) base = Math.max(p, Math.floor(target / 2))
  const last = pyramidReps.length - 1
  return pyramidReps.map((reps, i) => {
    const run = base * (target / base) ** (i / last)
    const catches = roundToProps ? Math.max(p, Math.round(run / p) * p) : Math.round(run)
    return { catches, reps }
  })
}

/** What happened in one row of a run: each attempt, in order, made or dropped. */
export interface PyramidRowResult {
  attempts: boolean[]
}

/** The part of a run the reading below needs. */
export interface PyramidRunState {
  rows: PyramidRow[]
  strict: boolean
  result: PyramidRowResult[]
}

const attemptsOf = (run: PyramidRunState, row: number): boolean[] => run.result[row]?.attempts ?? []

/**
 * How many of a row's reps are done. By default every attempt counts, a
 * drop as a missed rep; strict, only the made ones since the last drop.
 */
export function rowProgress(run: PyramidRunState, row: number): number {
  const attempts = attemptsOf(run, row)
  if (!run.strict) return attempts.length
  const lastDrop = attempts.lastIndexOf(false)
  return attempts.length - lastDrop - 1
}

export const rowDone = (run: PyramidRunState, row: number): boolean =>
  rowProgress(run, row) >= run.rows[row].reps

/** The row being worked on: the first not done, or rows.length once all are. */
export function activeRow(run: PyramidRunState): number {
  const i = run.rows.findIndex((_, row) => !rowDone(run, row))
  return i < 0 ? run.rows.length : i
}

export const runFinished = (run: PyramidRunState): boolean => activeRow(run) === run.rows.length

export type RowStatus = 'done' | 'now' | 'next' | 'locked'

/** Where a row stands: rows go strictly bottom to top. */
export function rowStatus(run: PyramidRunState, row: number): RowStatus {
  const active = activeRow(run)
  if (row < active) return 'done'
  if (row === active) return 'now'
  if (row === active + 1) return 'next'
  return 'locked'
}

/** Made attempts over all attempts, null before any. */
export function accuracy(attempts: boolean[]): number | null {
  if (attempts.length === 0) return null
  return attempts.filter(Boolean).length / attempts.length
}

export const rowAccuracy = (run: PyramidRunState, row: number): number | null =>
  accuracy(attemptsOf(run, row))

export const runAccuracy = (run: PyramidRunState): number | null =>
  accuracy(run.result.flatMap((r) => r.attempts))

/** The run with one attempt more on its active row. A finished run takes none. */
export function recordAttempt<R extends PyramidRunState>(run: R, made: boolean): R {
  const row = activeRow(run)
  if (row === run.rows.length) return run
  const result = run.rows.map((_, i) => ({ attempts: [...attemptsOf(run, i)] }))
  result[row].attempts.push(made)
  // Rows nobody has reached yet stay out of the stored result.
  while (result.length > 0 && result[result.length - 1].attempts.length === 0) result.pop()
  return { ...run, result }
}

/** What the coach suggests, if anything. */
export type CoachAdvice =
  | { kind: 'row'; row: number; accuracy: number }
  | { kind: 'overall'; accuracy: number }

/**
 * The coach speaks only between rows and at the end, never mid-row: after a
 * row whose accuracy fell short of the target, it suggests lowering the rows
 * still to come; at the end, when the whole run fell short, lowering the next
 * pyramid. `targetAccuracy` is in percent.
 */
export function coachAdvice(run: PyramidRunState, targetAccuracy: number): CoachAdvice | null {
  const target = targetAccuracy / 100
  const active = activeRow(run)
  if (active === run.rows.length) {
    const overall = runAccuracy(run)
    return overall !== null && overall < target ? { kind: 'overall', accuracy: overall } : null
  }
  if (active === 0 || attemptsOf(run, active).length > 0) return null
  const finished = rowAccuracy(run, active - 1)
  return finished !== null && finished < target
    ? { kind: 'row', row: active - 1, accuracy: finished }
    : null
}

/** By how much the coach lowers a target. */
export const coachStep = 0.1

/** The run with the rows not yet started lowered by the coach's step, each still at least `props`. */
export function lowerRemainingRows<R extends PyramidRunState>(run: R, props: number): R {
  const active = activeRow(run)
  const p = Math.max(1, Math.round(props))
  return {
    ...run,
    rows: run.rows.map((r, i) =>
      i < active || attemptsOf(run, i).length > 0
        ? r
        : { ...r, catches: Math.max(p, Math.round(r.catches * (1 - coachStep))) },
    ),
  }
}

/** The settings with the next pyramid's target lowered by the coach's step. */
export function lowerTarget(settings: PyramidSettings | null | undefined): PyramidSettings {
  const { improvementPercent } = pyramidSettings(settings)
  return {
    ...settings,
    improvementPercent: Math.max(
      pyramidLimits.improvementPercent.min,
      Math.round(improvementPercent - coachStep * 100),
    ),
  }
}

/** The settings as an entry stores them: only what differs from the defaults. */
export function storedSettings(s: PyramidSettings): PyramidSettings {
  return Object.fromEntries(
    Object.entries(s).filter(
      ([k, v]) =>
        v !== undefined && v !== null && v !== pyramidDefaults[k as keyof PyramidSettings],
    ),
  )
}
