import type { AnimationSpec, ResolvedEvent } from './choreoDoc'
import { simThrow, type LadderThrow } from './ladder'
import { smooth } from './pose'
import type { SimArrival, SimInput, Vec3 } from './types'

/**
 * The part of the siteswap engine's routine (the wasm module's `routine`)
 * the animator reads: the throws of several patterns, one after the other.
 */
export interface RoutineThrows {
  /** Per pattern its first beat, the beat after its last, and the beat its own beat 0 falls on. */
  parts: { start: number; end: number; origin: number; span: number }[]
  throws: LadderThrow[]
  /** The beat from which the throws are the last pattern's full period. */
  loop: number
  arrives: { prop: number; beat: number; hand: number }[]
}

/** How one of a routine's patterns is juggled. */
export interface RoutineStyle {
  /** The pattern's length in beats. */
  period: number
  /** Compiled for the pattern on its own (compileChoreo). */
  spec: AnimationSpec
  dwellBeats: number
  tempo: number
}

/** What buildSim animates a routine with. */
export interface Routine {
  input: SimInput
  opts: { spec: AnimationSpec; dwellBeats: number; tempo: number }
  /** The sim beat each pattern starts on, and the one it ends on: the throws from there to the next start join the two. */
  starts: number[]
  ends: number[]
}

/** How long a prop thrown to the juggler is in the air, in seconds, and where it comes from on the right. */
const ARRIVE_SECONDS = 1.1
const ARRIVE_FROM: Vec3 = [190, 70, 105]

/** How much longer each further prop flies that is thrown in to the same catch, so it passes above the one before. */
const ARRIVE_LATER = 0.25

/** The fewest beats the tempo takes to change from one pattern's to the next's. */
const TEMPO_BEATS = 4

const mod = (a: number, n: number) => ((a % n) + n) % n
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/**
 * A routine as one pattern with a long entry: the last pattern is what the
 * sim loops, from its beat 0 on, and everything before it is made once, on
 * the beats before 0. Each hand's event is the one the style of the pattern
 * it belongs to has for it; between two patterns the next one's, where it
 * has one on that beat.
 */
export function joinRoutine(join: RoutineThrows, styles: RoutineStyle[]): Routine {
  const { loop } = join
  const parts = join.parts.map((part, i) => ({
    ...part,
    ...styles[i],
    byBeat: styles[i].spec.events.map((es) => new Map(es.map((e) => [e.beat, e]))),
    // how many beats into its choreography the pattern starts, see below
    shift: 0,
  }))
  type Part = (typeof parts)[number]
  const last = parts[parts.length - 1]
  const eventIn = (p: Part, hand: number, beat: number) =>
    p.byBeat[hand].get(mod(beat - p.origin + p.shift, p.spec.cycle))
  const throwBeats = [0, 1].map((hand) => [
    ...new Set(join.throws.filter((t) => t.hand === hand).map((t) => t.beat)),
  ])

  // A choreography longer than its pattern (a Mills Mess on a cascade) can
  // start on any of the pattern's rounds: on the one whose first catches are
  // nearest to where the hands are.
  parts.forEach((p, i) => {
    if (i === 0) return
    const before = parts[i - 1]
    // the same choreography, with another prop or spin, just goes on
    if (JSON.stringify(before.spec.events) === JSON.stringify(p.spec.events)) {
      p.shift = mod(p.origin - before.origin + before.shift, p.spec.cycle)
      return
    }
    const way = () =>
      [0, 1].reduce((sum, hand) => {
        const from = throwBeats[hand].findLast((b) => b < before.end)
        const to = throwBeats[hand].find((b) => b >= p.start)
        const thrown = from === undefined ? undefined : eventIn(before, hand, from)
        const caught = to === undefined ? undefined : eventIn(p, hand, to)
        return thrown && caught ? sum + dist(thrown.thr, caught.cat) : sum
      }, 0)
    let best = { shift: 0, way: Infinity }
    for (let shift = 0; shift < p.spec.cycle; shift += p.span) {
      p.shift = shift
      const w = way()
      if (w < best.way - 1e-6) best = { shift, way: w }
    }
    p.shift = best.shift
  })

  const partAt = (beat: number) => parts.findLast((p) => p.start <= beat) ?? parts[0]
  const entry = [0, 1].map((hand) => {
    const beats = throwBeats[hand].filter((b) => b < loop)
    return beats.map((beat, k): ResolvedEvent => {
      const p = partAt(beat)
      const next = beat < p.end ? undefined : parts[parts.indexOf(p) + 1]
      const style = next && eventIn(next, hand, beat) ? next : p
      const e = eventIn(style, hand, beat)
      if (!e) throw new Error(`no event for hand ${hand} on beat ${beat} of the routine`)
      // the way to a catch elsewhere, in another pattern, is not the one this style goes
      const after = beats[k + 1]
      const own = after !== undefined && eventIn(p, hand, after)?.cat
      const to = after !== undefined && eventIn(partAt(after), hand, after)?.cat
      const leaves = after !== undefined && !next && !(own && to && dist(own, to) < 1e-6)
      return {
        ...e,
        beat: beat - loop,
        dwell: e.dwell ?? style.dwellBeats,
        ...(leaves && { emptyVia: [], emptyT: [] }),
      }
    })
  }) as [ResolvedEvent[], ResolvedEvent[]]

  // the last choreography from the beat the loop starts on
  const from = loop - last.origin + last.shift
  const events = last.spec.events.map((es) =>
    es
      .map((e) => ({ ...e, beat: mod(e.beat - from, last.spec.cycle) }))
      .sort((a, b) => a.beat - b.beat),
  ) as [ResolvedEvent[], ResolvedEvent[]]

  // from one pattern's tempo to the next's, gently, while they are joined
  const changes = parts.slice(1).map((p, i) => {
    const { end, tempo } = parts[i]
    const wait = Math.max(0, TEMPO_BEATS - (p.start - end)) / 2
    return {
      by: p.tempo - tempo,
      from: end - wait - loop,
      to: Math.min(0, p.start + wait - loop),
    }
  })
  const tempoAt = (beat: number) =>
    changes.reduce((sum, c) => sum + c.by * smooth(c.from, c.to, beat), parts[0].tempo)

  const arrives = join.arrives.map(({ prop, beat, hand }, i): SimArrival => {
    const nth = join.arrives.slice(0, i).filter((a) => a.beat === beat && a.hand === hand).length
    const [x, y, z] = ARRIVE_FROM
    return {
      prop,
      hand,
      beat: beat - loop,
      from: [hand === 0 ? x : -x, y, z],
      height: (ARRIVE_SECONDS + nth * ARRIVE_LATER) * tempoAt(beat - loop),
    }
  })
  const throws = join.throws.map((t) => ({ ...simThrow(t), beat: t.beat - loop }))
  return {
    input: {
      period: last.period,
      fullPeriod: last.end - loop,
      throws: throws.filter((t) => t.beat >= 0),
      entry: throws.filter((t) => t.beat < 0),
      arrives,
      tempoAt,
    },
    opts: {
      spec: {
        ...last.spec,
        events,
        entry,
        problems: [...new Set(parts.flatMap((p) => p.spec.problems))],
      },
      dwellBeats: last.dwellBeats,
      tempo: last.tempo,
    },
    starts: parts.map((p) => p.start - loop),
    ends: parts.map((p) => p.end - loop),
  }
}
