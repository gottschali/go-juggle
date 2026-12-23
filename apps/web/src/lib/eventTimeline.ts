import { lcm, type Segment, type Sim, type SimInput, type SimThrow } from '@gojuggle/animator-core'

// The event timeline's model: what the timeline draws, independent of how
// (EventTimeline draws it as a row per hand; a causal diagram or a plain
// time axis could draw the same). It is built from a sim the animator
// built, so it shows the animation as it plays, in its own beats.

/** One hand's moment of holding: from a catch (or a held prop's start) to its throw, or on to the next catch where it holds a 2. */
export interface TimelineEvent {
  /** Unique in the model, stable for the same sim: `<lane>:<throw beat>`. */
  id: string
  lane: number
  /** Beats from the loop's start; end > start. A hold across the loop's end is split in two. */
  start: number
  end: number
  /** Where the event throws, in beats from the loop's start; null for a piece without its throw. */
  at: number | null
  /** The throws made at `at`, as siteswap writes them: 4x, 2T, [43]; empty where it throws nothing. */
  label: string
}

export interface TimelineModel {
  /**
   * Beats until the hands' events repeat, the throws with them: the
   * timeline's width. The animation's loop is a whole number of these.
   */
  length: number
  /** Sim beats a beat of the pattern takes (a polyrhythm's grid), for the ticks. */
  unit: number
  lanes: { id: string; label: string }[]
  events: TimelineEvent[]
  /** The props' flights thrown in the timeline's beats, a held 2 not among them. */
  flights: TimelineFlight[]
}

/** A prop in the air: from the hold that throws it to the hold that catches it. */
export interface TimelineFlight {
  from: number
  to: number
  /** The throw, in beats from the loop's start, in (0, length]. */
  at: number
  /** The catch: after the throw, so past the timeline's length where it lands in its next round. */
  catchAt: number
  /** The holds at either end (ids of the model's events, without a split hold's `~`). */
  thrownBy: string
  caughtBy: string
}

const LANES = [
  { id: 'right', label: 'Right' },
  { id: 'left', label: 'Left' },
]

/**
 * A hand's throws on one beat, as siteswap writes them: an x on a crossing
 * throw only in a sync pattern (async, an odd throw crosses unmarked).
 */
function throwLabel(throws: SimThrow[], unit: number, sync: boolean): string {
  const one = (t: SimThrow) => {
    const h = Math.round((t.height / unit) * 100) / 100
    return `${h}${sync && t.to !== t.hand ? 'x' : ''}${t.tossed ? 'T' : ''}`
  }
  const sorted = [...throws].sort((a, b) => b.height - a.height || a.index - b.index)
  return sorted.length > 1 ? `[${sorted.map(one).join('')}]` : sorted.map(one).join('')
}

const mod = (a: number, n: number) => ((a % n) + n) % n

/**
 * The beats after which the throws repeat, which prop each throw is aside:
 * a divisor of the full period, which also waits for every prop to be back
 * where it began ([35]1231 throws the same every 10 beats, its props are
 * back after 30). Over these the holds look alike, each holding another prop.
 */
export function throwsRepeat(input: SimInput): number {
  const n = input.fullPeriod
  const key = (t: SimThrow, beat: number) =>
    `${t.hand}|${beat}|${t.height}|${t.to}|${t.tossed ? 'T' : ''}`
  const all = new Set(input.throws.map((t) => key(t, t.beat)))
  for (let p = 1; p < n; p++) {
    if (n % p !== 0) continue
    if (input.throws.every((t) => all.has(key(t, (t.beat + p) % n)))) return p
  }
  return n
}

/**
 * The events of `sim` until they repeat, from its loop's start: each hand's holds, a block
 * from where it catches to where it throws, labelled with what it throws.
 * Built from the hands' carry segments that hold props, so a held 2 shows
 * as a hold running through to the next throw.
 */
export function timelineFromSim(
  sim: Sim,
  input: SimInput,
  /** Over the beats the holds repeat in (throwsRepeat), not until the props are back where they began. */
  folded = false,
): TimelineModel {
  const { start } = sim.loop
  // the hands' paths and the pattern's throws both repeat after this, within the animation's loop
  const len = Math.min(
    sim.loop.len,
    lcm(sim.pathLen, folded ? throwsRepeat(input) : input.fullPeriod),
  )
  const unit = sim.unit ?? 1
  const events: TimelineEvent[] = []
  // sync: both hands throw on some beat
  const sync = input.throws.some((a) =>
    input.throws.some((b) => a.beat === b.beat && a.hand !== b.hand),
  )
  const throwsAt = (lane: number, beat: number) =>
    input.throws.filter((t) => t.hand === lane && t.beat === mod(beat, input.fullPeriod))
  // a hold's id, the same for the hold a round of the timeline later
  const holdId = (lane: number, t1: number) => {
    const end = mod(t1 - start, len) || len
    return `${lane}:${throwsAt(lane, t1).length ? '' : 'held '}${Math.round(end * 1000) / 1000}`
  }
  // the hands' holds by the prop and where they catch or throw it
  const key = (prop: number, beat: number) => `${prop}@${Math.round(beat * 1000)}`
  const thrower = new Map<string, { lane: number; id: string }>()
  const catcher = new Map<string, { lane: number; id: string }>()
  sim.handSegs.forEach((segs: Segment[], lane) => {
    for (const seg of segs) {
      if (seg.kind !== 'carry') continue
      for (const p of seg.props ?? []) {
        thrower.set(key(p, seg.t1), { lane, id: holdId(lane, seg.t1) })
        catcher.set(key(p, seg.t0), { lane, id: holdId(lane, seg.t1) })
      }
    }
  })
  const flights: TimelineFlight[] = []
  sim.ballSegs.forEach((segs, prop) => {
    for (const f of segs) {
      if (f.kind !== 'flight' || f.t0 <= start || f.t0 > start + len) continue
      const by = thrower.get(key(prop, f.t0))
      const into = catcher.get(key(prop, f.t1))
      if (!by || !into) continue
      flights.push({
        from: by.lane,
        to: into.lane,
        at: f.t0 - start,
        catchAt: f.t1 - start,
        thrownBy: by.id,
        caughtBy: into.id,
      })
    }
  })
  sim.handSegs.forEach((segs: Segment[], lane) => {
    for (const seg of segs) {
      if (seg.kind !== 'carry' || !seg.props?.length) continue
      // the holds that end in this loop
      if (seg.t1 <= start || seg.t1 > start + len) continue
      const made = throwsAt(lane, seg.t1)
      const end = seg.t1 - start
      // a hold that ends without a throw: a held prop (a 2) carried on to the next catch
      const at = made.length ? end : null
      const label = made.length ? throwLabel(made, unit, sync) : ''
      const id = holdId(lane, seg.t1)
      const from = seg.t0 - start
      if (from >= 0) {
        events.push({ id, lane, start: from, end, at, label })
      } else {
        // across the loop's start: its first part at the loop's end
        events.push({ id, lane, start: 0, end, at, label })
        events.push({ id: `${id}~`, lane, start: len + from, end: len, at: null, label })
      }
    }
  })
  events.sort((a, b) => a.lane - b.lane || a.start - b.start)
  return { length: len, unit, lanes: LANES.slice(0, sim.handSegs.length), events, flights }
}

/** The event `beat` (in beats from the loop's start) falls in on `lane`, if any. */
export function eventAt(model: TimelineModel, lane: number, beat: number): TimelineEvent | null {
  const b = mod(beat, model.length)
  return model.events.find((e) => e.lane === lane && b >= e.start && b < e.end) ?? null
}
