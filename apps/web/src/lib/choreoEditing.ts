import {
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
 * Whether the editors mirror each change onto the other hand, and how far
 * apart its events are: `mirror` as the user set it, or, where they
 * haven't (null), on wherever the pattern's two hands throw the same
 * sequence.
 */
export function symmetryOf(
  doc: EventChoreo | null,
  throws: SimThrow[] | undefined,
  mirror: boolean | null,
): { on: boolean; shift: number; symmetric: boolean } {
  const shift = doc && throws ? mirrorShift(doc, throws) : null
  return { on: mirror ?? shift !== null, shift: shift ?? 0, symmetric: shift !== null }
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

/**
 * How many slots on the left hand's events are the right hand's mirrored:
 * the left hand's slot i throws what the right hand's slot i + shift does.
 * 0 for a cascade, half the slots for a box written with a *; null where
 * the pattern isn't symmetric, or the movement has fewer slots than the
 * pattern has events (A slot per event gives it them).
 */
export function mirrorShift(doc: EventChoreo, throws: SimThrow[]): number | null {
  const [right, left] = [handEvents(throws, 0), handEvents(throws, 1)]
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
