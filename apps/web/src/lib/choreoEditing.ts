import {
  lcm,
  type ChoreoEvent,
  type EventChoreo,
  type SimThrow,
  type Vec3,
} from '@gojuggle/animator-core'
import type { ChoreoPointRef } from '@gojuggle/animator-react'

// What the choreography editors (ChoreoEditorPanel, the Pattern Animator,
// the review page) share about the points they edit.

const KIND_LABELS: Record<ChoreoPointRef['kind'], string> = {
  thr: 'throw',
  cat: 'catch',
  carryVia: 'carry via',
  emptyVia: 'empty via',
}
const HAND_LABELS = ['right hand', 'left hand']

/** A point of the movement in words: the hand, the beat of its slot, which point. */
export const pointLabel = (r: ChoreoPointRef) =>
  `${HAND_LABELS[r.hand] ?? `hand ${r.hand}`} · beat ${r.hand + 2 * r.slot} · ${KIND_LABELS[r.kind]}${
    r.kind === 'carryVia' || r.kind === 'emptyVia' ? ` ${r.index + 1}` : ''
  }`

const mirrorX = (p: Vec3): Vec3 => [-p[0], p[1], p[2]]
const mirrorEvent = (e: ChoreoEvent): ChoreoEvent => ({
  ...e,
  thr: mirrorX(e.thr),
  cat: mirrorX(e.cat),
  carryVia: e.carryVia.map(mirrorX),
  emptyVia: e.emptyVia.map(mirrorX),
})

export const midpoint = (a: Vec3, b: Vec3): Vec3 => [
  (a[0] + b[0]) / 2,
  (a[1] + b[1]) / 2,
  (a[2] + b[2]) / 2,
]

/**
 * A change to the movement at `changed`, made on both hands while editing
 * symmetrically: the other hand's same event (`shift` slots apart, as
 * mirrorShift finds it; 0 for a cascade) takes the changed event's mirror
 * image, its vias with it. For the editors' drags in the scene and their
 * panel's changes alike.
 */
export function withMirror(
  doc: EventChoreo,
  changed: ChoreoPointRef,
  mirror: boolean,
  shift = 0,
): EventChoreo {
  if (!mirror) return doc
  const from = doc.events[changed.hand]?.[changed.slot]
  const other = 1 - changed.hand
  const n = doc.events[other]?.length ?? 0
  if (!from || n === 0) return doc
  // the right hand's slot i + shift is the left's i
  const j = changed.hand === 0 ? changed.slot - shift : changed.slot + shift
  const slot = ((j % n) + n) % n
  return {
    ...doc,
    events: doc.events.map((slots, h) =>
      h === other ? slots.map((e, i) => (i === slot ? mirrorEvent(from) : e)) : slots,
    ),
  }
}

/**
 * Whether the editors keep the hands symmetric, making each change on both
 * (mirrored onto the other hand), and how far apart the hands' events are:
 * `mirror` as the user set it, or, where they haven't (null), on wherever
 * the pattern's two hands throw the same sequence and the movement is
 * already symmetric. A one-sided movement (the Factory, a statue) starts
 * off, so a change to one side doesn't spoil it.
 */
export function symmetryOf(
  doc: EventChoreo | null,
  throws: SimThrow[] | undefined,
  mirror: boolean | null,
): { on: boolean; shift: number; symmetric: boolean } {
  const shift = doc && throws ? mirrorShift(doc, throws) : null
  const symmetric = shift !== null
  return {
    on: mirror ?? (symmetric && handsMirrored(doc!, shift)),
    shift: shift ?? 0,
    symmetric,
  }
}

/** How far (cm) a point may be from its mirror image on the other hand and still count as one. */
const MIRROR_TOLERANCE_CM = 0.5

/**
 * Whether the left hand's events are the right hand's mirrored, `shift`
 * slots apart (mirrorShift): every catch, throw and via point within
 * MIRROR_TOLERANCE_CM.
 */
export function handsMirrored(doc: EventChoreo, shift: number): boolean {
  const [right, left] = doc.events
  const n = right.length
  if (n !== left.length) return false
  const near = (a: Vec3, b: Vec3) =>
    Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= MIRROR_TOLERANCE_CM
  const allNear = (a: Vec3[], b: Vec3[]) =>
    a.length === b.length && a.every((p, i) => near(p, b[i]))
  return left.every((l, i) => {
    const r = mirrorEvent(right[(i + shift) % n])
    return (
      near(l.cat, r.cat) &&
      near(l.thr, r.thr) &&
      allNear(l.carryVia, r.carryVia) &&
      allNear(l.emptyVia, r.emptyVia)
    )
  })
}

/** A hand's events in order, each as the throws it makes (4x, 2T, a multiplex as [43]). */
function handEvents(throws: SimThrow[], hand: number): string[] {
  const byBeat = new Map<number, string[]>()
  for (const t of throws) {
    if (t.hand !== hand) continue
    const label = `${t.height}${t.to !== t.hand ? 'x' : ''}${t.tossed ? 'T' : ''}`
    byBeat.set(t.beat, [...(byBeat.get(t.beat) ?? []), label])
  }
  return [...byBeat.entries()].sort((a, b) => a[0] - b[0]).map(([, l]) => l.sort().join(','))
}

/** The shortest start of a hand's events that they repeat (3x 3x 3x is 3x), so a movement of fewer slots than the full period fits. */
function shortestRepeat(events: string[]): string[] {
  const n = events.length
  for (let p = 1; p < n; p++) {
    if (n % p === 0 && events.every((e, i) => e === events[i % p])) return events.slice(0, p)
  }
  return events
}

/**
 * How many slots on the left hand's events are the right hand's mirrored:
 * the left hand's slot i throws what the right hand's slot i + shift does.
 * 0 for a cascade, half the slots for a box written with a *; null where
 * the pattern isn't symmetric, or the movement has fewer slots than the
 * pattern has events (Points for each event gives it them).
 */
export function mirrorShift(doc: EventChoreo, throws: SimThrow[]): number | null {
  const [right, left] = [
    shortestRepeat(handEvents(throws, 0)),
    shortestRepeat(handEvents(throws, 1)),
  ]
  const n = doc.events[0].length
  if (!right.length || !left.length || n !== doc.events[1].length) return null
  if (n % right.length !== 0 || n % left.length !== 0) return null
  for (let shift = 0; shift < n; shift++) {
    let fits = true
    for (let i = 0; i < n && fits; i++) {
      fits = left[i % left.length] === right[(i + shift) % right.length]
    }
    if (fits) return shift
  }
  return null
}

/**
 * The movement with one hand's events copied onto the other, mirrored and
 * `shift` slots apart (mirrorShift): for a symmetric trick whose one side
 * is right, so the other side is the same.
 */
export function mirrorHandOnto(doc: EventChoreo, from: 0 | 1, shift: number): EventChoreo {
  const src = doc.events[from]
  const n = src.length
  const copied = src.map((_, i) => {
    // the right hand's slot i + shift is the left's i, the left's i - shift the right's i
    const j = from === 0 ? i + shift : i - shift
    return mirrorEvent(src[((j % n) + n) % n])
  })
  const events = from === 0 ? [src, copied] : [copied, src]
  return { ...doc, events }
}

/** The beats a movement takes to give every event of a pattern of `fullPeriod` beats its own slot. */
export const eventPeriod = (doc: EventChoreo, fullPeriod: number) =>
  lcm(lcm(doc.period, fullPeriod), 2)

/**
 * The movement on the fewest slots that moves the same: where every event
 * of a hand repeats one of a shorter cycle (a slot per event nobody has
 * moved apart yet), that cycle's slots alone. The way back from a slot per
 * event (expandChoreo).
 */
export function sharedChoreo(doc: EventChoreo): EventChoreo {
  const same = (a: ChoreoEvent, b: ChoreoEvent) => JSON.stringify(a) === JSON.stringify(b)
  for (let period = 2; period < doc.period; period += 2) {
    if (doc.period % period !== 0) continue
    const n = period / 2
    if (doc.events.every((slots) => slots.every((e, s) => same(e, slots[s % n]))))
      return { period, events: doc.events.map((slots) => slots.slice(0, n)) }
  }
  return doc
}

const dist2 = (a: Vec3, b: Vec3) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2

/** The squared distance from p to the segment from a to b. */
function toSegment2(p: Vec3, a: Vec3, b: Vec3): number {
  const ab: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const len2 = dist2(a, b)
  const u =
    len2 > 0
      ? Math.min(
          1,
          Math.max(
            0,
            ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / len2,
          ),
        )
      : 0
  return dist2(p, [a[0] + u * ab[0], a[1] + u * ab[1], a[2] + u * ab[2]])
}

/**
 * Where among a way's points (`vias`, from `from` to `to`) a point at `pos`
 * goes: before the via that ends the stretch of the way nearest to it.
 */
export function viaIndexAt(from: Vec3, vias: Vec3[], to: Vec3, pos: Vec3): number {
  const pts = [from, ...vias, to]
  let best = 0
  for (let i = 1; i < pts.length - 1; i++) {
    if (toSegment2(pos, pts[i], pts[i + 1]) < toSegment2(pos, pts[best], pts[best + 1])) best = i
  }
  return best
}
