import { lcm } from './math'
import type { ChoreoEvent, ChoreoFn, Vec3 } from './types'

// EventChoreo: the editable/serializable form of a choreography, so a
// preset and an editor document share one format. A ChoreoFn is opaque code; this is the same
// information as plain data so the choreography editor can show and move the
// control points, then hand buildSim an equivalent fn via choreoFromEvents.
//
// buildSim only ever queries a ChoreoFn at (hand, beat) with
// beat % 2 === hand (sim.ts' choreoBeat: a hand's n-th slot is asked about
// beat 2n + hand, async or sync), so a fn with
// choreoPeriod `period` has exactly lcm(period, 2) / 2 distinct events per
// hand. `events[hand][slot]` covers the beat class
// beat ≡ hand + 2 * slot (mod period); `period` here is always the even
// effective period, doubled from an odd choreoPeriod if needed.
export interface EventChoreo {
  period: number
  events: ChoreoEvent[][]
}

const cloneVec = (v: Vec3): Vec3 => [v[0], v[1], v[2]]
const cloneEvent = (e: ChoreoEvent): ChoreoEvent => ({
  thr: cloneVec(e.thr),
  cat: cloneVec(e.cat),
  carryVia: e.carryVia.map(cloneVec),
  emptyVia: e.emptyVia.map(cloneVec),
  ...(e.carryT && { carryT: [...e.carryT] }),
  ...(e.emptyT && { emptyT: [...e.emptyT] }),
  ...(e.catchPose && { catchPose: e.catchPose }),
  ...(e.throwPose && { throwPose: e.throwPose }),
})

/**
 * Samples a ChoreoFn into an EventChoreo document. Events are deep-copied so
 * editing the document never mutates whatever the fn returns (presets return
 * fresh literals today, but that's not part of the ChoreoFn contract).
 */
export function eventsFromChoreo(fn: ChoreoFn, period: number): EventChoreo {
  const P = lcm(Math.max(1, Math.round(period)), 2)
  const events = [0, 1].map((hand) =>
    Array.from({ length: P / 2 }, (_, slot) => cloneEvent(fn(hand, hand + 2 * slot))),
  )
  return { period: P, events }
}

/**
 * Wraps an EventChoreo document back into a ChoreoFn for buildSim. Inverse
 * of eventsFromChoreo on every (hand, beat) pair buildSim actually queries
 * (beat % 2 === hand); other beats fall back to the hand's nearest slot.
 */
export function choreoFromEvents(doc: EventChoreo): ChoreoFn {
  const P = doc.period
  return (hand, beat) => {
    const slots = doc.events[hand]
    const slot = Math.floor(((((beat - hand) % P) + P) % P) / 2) % slots.length
    return slots[slot]
  }
}

/** Whether `times` time `n` points: one each, rising, between 0 and 1. */
export const timesFit = (times: number[] | undefined, n: number): times is number[] =>
  times?.length === n && times.every((t, i) => t > 0 && t < 1 && (i === 0 || t > times[i - 1]))

/**
 * When a way from `from` to `to` passes each of its points, as fractions of
 * its time: the times stored with them where they fit (timesFit), else as the
 * centripetal spline spaces them, each step the square root of its length.
 */
export function viaTimes(from: Vec3, vias: Vec3[], to: Vec3, stored?: number[]): number[] {
  if (timesFit(stored, vias.length)) return stored
  const pts = [from, ...vias, to]
  const steps = pts
    .slice(1)
    .map((p, i) =>
      Math.max(Math.sqrt(Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1], p[2] - pts[i][2])), 1e-6),
    )
  const total = steps.reduce((a, b) => a + b, 0)
  let at = 0
  return vias.map((_, i) => (at += steps[i]) / total)
}

/** A slot's two ways' times, each where its points have any, as viaTimes gives them. */
export function slotTimes(
  slots: ChoreoEvent[],
  slot: number,
): Pick<ChoreoEvent, 'carryT' | 'emptyT'> {
  const e = slots[slot]
  const next = slots[(slot + 1) % slots.length].cat
  return {
    ...(e.carryVia.length && { carryT: viaTimes(e.cat, e.carryVia, e.thr, e.carryT) }),
    ...(e.emptyVia.length && { emptyT: viaTimes(e.thr, e.emptyVia, next, e.emptyT) }),
  }
}

/**
 * A hand's slots with every via's time written down (slotTimes), so that a
 * point moved or added after keeps the others' times: what an edit does
 * first.
 */
export const withSlotTimes = (slots: ChoreoEvent[]): ChoreoEvent[] =>
  slots.map((e, slot) => ({ ...e, ...slotTimes(slots, slot) }))

// Editing helpers: what the choreography editors (the Pattern Animator,
// the review page) do to a document beside moving one point.

/** One point of a document: a hand's slot, which point, and which via. */
export interface ChoreoPoint {
  hand: number
  slot: number
  kind: 'thr' | 'cat' | 'carryVia' | 'emptyVia'
  /** The via's index; 0 for a throw or a catch. */
  index: number
}

const neg = (p: Vec3): Vec3 => [-p[0], p[1], p[2]]

/** The point `r` addresses, if the document has it. */
export function choreoPointAt(doc: EventChoreo, r: ChoreoPoint): Vec3 | undefined {
  const e = doc.events[r.hand]?.[r.slot]
  if (!e) return undefined
  return r.kind === 'thr' || r.kind === 'cat' ? e[r.kind] : e[r.kind][r.index]
}

/**
 * The document with the other hand made the mirror image of `r`'s, for the
 * part `r` is on: the same slot of the other hand (the beat beside it, as the
 * mirror modifier pairs them) gets the point with its x mirrored, or, for a
 * via, the whole way it is on, so the two keep the same number of points.
 * What an editor does after each change while editing symmetrically.
 */
export function mirroredFrom(doc: EventChoreo, r: ChoreoPoint): EventChoreo {
  const from = doc.events[r.hand]?.[r.slot]
  const other = 1 - r.hand
  if (!from || !doc.events[other]?.[r.slot]) return doc
  return {
    period: doc.period,
    events: doc.events.map((slots, h) =>
      h !== other
        ? slots
        : slots.map((e, s) => {
            if (s !== r.slot) return e
            if (r.kind === 'thr' || r.kind === 'cat') return { ...e, [r.kind]: neg(from[r.kind]) }
            const times = r.kind === 'carryVia' ? 'carryT' : 'emptyT'
            const { [times]: _, ...rest } = e
            return {
              ...rest,
              [r.kind]: from[r.kind].map(neg),
              ...(from[times] && { [times]: [...from[times]] }),
            }
          }),
    ),
  }
}

/**
 * The movement over `period` beats (made a multiple of its own and even):
 * the same as before, but with a slot for each event of a longer cycle, so
 * that events which shared one (three props on a two-beat movement) can be
 * moved apart.
 */
export function expandChoreo(doc: EventChoreo, period: number): EventChoreo {
  const P = lcm(lcm(doc.period, Math.max(1, Math.round(period))), 2)
  return P === doc.period ? doc : eventsFromChoreo(choreoFromEvents(doc), P)
}

/** How far (cm) from the line between its neighbours a via may be and still be dropped by simplifyChoreo. */
export const SIMPLIFY_TOLERANCE_CM = 2

/** The distance from p to the segment from a to b. */
function toSegment(p: Vec3, a: Vec3, b: Vec3): number {
  const ab: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const ap: Vec3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]]
  const len2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2]
  const u =
    len2 > 0 ? Math.min(1, Math.max(0, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / len2)) : 0
  return Math.hypot(ap[0] - u * ab[0], ap[1] - u * ab[1], ap[2] - u * ab[2])
}

/**
 * The movement with fewer points: each via that lies within `toleranceCm`
 * of the line between its neighbours is dropped (the nearest first, again
 * until none is), and every point is rounded to `gridCm`. A movement read
 * from a GIF or drawn by hand comes with points that only add wobble.
 */
export function simplifyChoreo(
  doc: EventChoreo,
  { toleranceCm = SIMPLIFY_TOLERANCE_CM, gridCm = 1 } = {},
): EventChoreo {
  const snap = (p: Vec3): Vec3 =>
    gridCm > 0 ? (p.map((c) => Math.round(c / gridCm) * gridCm || 0) as Vec3) : p
  // the points left, with their times
  const thin = (from: Vec3, vias: Vec3[], to: Vec3, stored?: number[]) => {
    const pts = [...vias]
    const times = viaTimes(from, vias, to, stored)
    for (;;) {
      let best = -1
      let bestD = toleranceCm
      for (let i = 0; i < pts.length; i++) {
        const d = toSegment(
          pts[i],
          i === 0 ? from : pts[i - 1],
          i === pts.length - 1 ? to : pts[i + 1],
        )
        if (d <= bestD) [best, bestD] = [i, d]
      }
      if (best < 0) return { pts, times }
      pts.splice(best, 1)
      times.splice(best, 1)
    }
  }
  return {
    period: doc.period,
    events: doc.events.map((slots) =>
      slots.map((e, s) => {
        const next = slots[(s + 1) % slots.length].cat
        const carry = thin(e.cat, e.carryVia, e.thr, e.carryT)
        const empty = thin(e.thr, e.emptyVia, next, e.emptyT)
        const { carryT: _c, emptyT: _e, ...rest } = e
        return {
          ...rest,
          thr: snap(e.thr),
          cat: snap(e.cat),
          carryVia: carry.pts.map(snap),
          emptyVia: empty.pts.map(snap),
          ...(carry.pts.length && { carryT: carry.times }),
          ...(empty.pts.length && { emptyT: empty.times }),
        }
      }),
    ),
  }
}
