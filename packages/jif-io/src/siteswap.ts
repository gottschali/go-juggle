import type { Jif } from './schema'

// Beats a document may take until its throws are back in the same hands. Far
// above any pattern's; it keeps a hostile file from asking for endless work.
const MAX_BEATS = 5000
// The hands of ten jugglers, the most a passing pattern has here: how many
// lengths of a period are tried.
const MAX_HANDS = 20
// The highest throw siteswap notation writes as one character (o).
const MAX_HEIGHT = 24

/**
 * The siteswap a JIF document's throws write, in its shortest period:
 *
 * - one limb throwing on each beat, the limbs taking turns: a vanilla or
 *   multiplex siteswap (531, [43]14). With two jugglers that is their
 *   four-handed siteswap (975).
 * - one juggler's two hands throwing together: a sync siteswap ((6x,4)(4,6x)).
 *
 * Null for what neither writes, such as jugglers passing in sync, limbs out
 * of turn, or throws between the beats. The throws decide, not the notation
 * the document says it was generated from. Without a repetition they have to
 * be whole periods written out.
 */
export function jifToSiteswap(jif: Jif): string | null {
  const hands = jif.limbs.length
  if (!hands || !jif.throws.length) return null
  // Beats count from the first throw: documents may start on any beat.
  const start = jif.throws[0].time
  const throws = jif.throws.map((t) => ({
    time: t.time - start,
    from: t.from,
    to: t.to,
    height: t.duration,
  }))
  const onBeat = throws.every(
    (t) => Number.isInteger(t.time) && Number.isInteger(t.height) && t.height <= MAX_HEIGHT,
  )
  if (!onBeat) return null
  const span = throws[throws.length - 1].time + 1
  const period = jif.repetition?.period
  if (period !== undefined) {
    return Number.isInteger(period) && period >= span ? write(jif, throws, period) : null
  }
  return span <= MAX_BEATS ? writeWithoutPeriod(jif, throws, span) : null
}

function write(jif: Jif, throws: TimedThrow[], period: number, next?: number[]): string | null {
  const beats = writeOut(jif, throws, period, next)
  const written = beats && (asyncBeats(beats, jif.limbs.length) ?? syncBeats(jif, beats))
  return written && shortestPeriod(written).join('')
}

/** The siteswap of a document that doesn't say when its throws repeat: the shortest period they fill. */
function writeWithoutPeriod(jif: Jif, throws: TimedThrow[], span: number): string | null {
  const hands = jif.limbs.length
  // The last beats may be empty, so the period can be a little longer than
  // the throws: a round of the hands at most.
  const periods = Array.from({ length: Math.min(hands, MAX_HANDS) }, (_, i) => span + i)
  const same = jif.limbs.map((_, i) => i)
  // First with every hand back at its own throws, as a document without a
  // limbPermutation has it.
  for (const period of periods) {
    const siteswap = closes(throws, period, same) && write(jif, throws, period)
    if (siteswap) return siteswap
  }
  // Then with the hands changed over, as after 531 written out once.
  for (const period of periods) {
    if (closes(throws, period)) {
      const beats: Throw[][] = Array.from({ length: period }, () => [])
      for (const t of throws) beats[t.time].push(t)
      const written = asyncBeats(beats, hands)
      if (written) return shortestPeriod(written).join('')
    }
    const swap = [1, 0]
    const siteswap = hands === 2 && closes(throws, period, swap) && write(jif, throws, period, swap)
    if (siteswap) return siteswap
  }
  return null
}

/**
 * Whether as many props land on every beat of the period as are thrown there.
 * With `next`, the limb that takes over each limb's throws a period later
 * (itself or its partner), they have to land in the hands that throw them.
 */
function closes(throws: TimedThrow[], period: number, next?: number[]): boolean {
  const held = new Map<string, number>()
  const add = (limb: number, beat: number, n: number) => {
    const swapped = Math.floor(beat / period) % 2 === 1
    const hand = next && (swapped ? next[limb] : limb)
    const key = `${hand}/${beat % period}`
    held.set(key, (held.get(key) ?? 0) + n)
  }
  for (const t of throws) {
    add(t.from, t.time, -1)
    add(t.to, t.time + t.height, 1)
  }
  return [...held.values()].every((n) => n === 0)
}

interface Throw {
  from: number
  to: number
  height: number
}

interface TimedThrow extends Throw {
  time: number
}

/** The throws of each beat, repeated until every limb is back at its own and the limbs' turns add up. */
function writeOut(
  jif: Jif,
  throws: TimedThrow[],
  period: number,
  next = jif.repetition?.limbPermutation ?? jif.limbs.map((_, i) => i),
): Throw[][] | null {
  const hands = jif.limbs.length
  const beats: Throw[][] = []
  let limbs = jif.limbs.map((_, i) => i)
  do {
    if (beats.length + period > MAX_BEATS) return null
    const start = beats.length
    for (let i = 0; i < period; i++) beats.push([])
    for (const t of throws) {
      beats[start + t.time].push({ from: limbs[t.from], to: limbs[t.to], height: t.height })
    }
    limbs = limbs.map((limb) => next[limb])
  } while (beats.length % hands !== 0 || limbs.some((limb, i) => limb !== i))
  return beats
}

const char = (height: number) => height.toString(36)

/** Throws from one hand at once: 0, 5 or [43]. */
const slot = (heights: string[]) =>
  heights.length > 1 ? `[${heights.join('')}]` : (heights[0] ?? '0')

function asyncBeats(beats: Throw[][], hands: number): string[] | null {
  // Whose turn each beat is, by the beat modulo the number of hands.
  const turns = new Map<number, number>()
  const takesTurn = (beat: number, limb: number) => {
    const known = turns.get(beat % hands)
    turns.set(beat % hands, limb)
    return known === undefined || known === limb
  }
  const inTurn = beats.every((beat, i) =>
    beat.every((t) => takesTurn(i, t.from) && takesTurn(i + t.height, t.to)),
  )
  if (!inTurn || new Set(turns.values()).size !== turns.size) return null
  return beats.map((beat) => slot(beat.map((t) => char(t.height))))
}

function syncBeats(jif: Jif, beats: Throw[][]): string[] | null {
  if (jif.jugglers.length !== 1 || jif.limbs.length !== 2) return null
  // Sync hands throw on every other beat, to a height of an even number.
  const even = beats.every((beat, i) =>
    i % 2 === 0 ? beat.every((t) => t.height % 2 === 0) : !beat.length,
  )
  if (!even || beats.length % 2) return null
  const hand = (beat: Throw[], limb: number) =>
    slot(
      beat.filter((t) => t.from === limb).map((t) => char(t.height) + (t.to === limb ? '' : 'x')),
    )
  return beats.filter((_, i) => i % 2 === 0).map((beat) => `(${hand(beat, 0)},${hand(beat, 1)})`)
}

function shortestPeriod(beats: string[]): string[] {
  for (let n = 1; n < beats.length; n++) {
    if (beats.length % n === 0 && beats.every((b, i) => b === beats[i % n]))
      return beats.slice(0, n)
  }
  return beats
}
