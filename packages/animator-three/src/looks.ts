import {
  heldEnd,
  type Ball,
  type FlightSeg,
  type Segment,
  type Sim,
  type Spin,
} from '@gojuggle/animator-core'
import { propMotion, type PropMotion, type PropType } from './props'
import type { Act, PropStyle } from './types'

// Default per-orbit prop palette; also the seed host apps should reuse when
// building a PropStyle so an unedited scene matches the renderer's own colors.
export const DEFAULT_PROP_COLORS = [
  '#4fc3f7',
  '#ffb74d',
  '#81c784',
  '#f06292',
  '#ba68c8',
  '#ffd54f',
  '#e57373',
  '#64b5f6',
]

/** Fully resolved per-ball appearance, recomputed when the sim or PropStyle changes. */
export interface ResolvedProp {
  type: PropType
  color: string
  /** How it turns; none for a ball, which is symmetric. */
  motion: PropMotion | null
}

/** One ball's shape, color and spin from the PropStyle (global + per-id override). */
function styleOf(prop: PropStyle, ball: Ball) {
  const ov = prop.overrides[ball.id]
  const type = ov?.type ?? prop.type
  const palette = prop.colors.length ? prop.colors : DEFAULT_PROP_COLORS
  const color =
    ov?.color ?? palette[(prop.colorBy === 'prop' ? ball.id : ball.orbit) % palette.length]
  return { type, color, spin: ov?.spin ?? prop.spins?.[type] }
}

export const resolveProps = (prop: PropStyle, sim: Sim): ResolvedProp[] =>
  sim.balls.map((ball, i) => {
    const { type, color, spin } = styleOf(prop, ball)
    return { type, color, motion: propMotion(type, spin, sim.ballSegs[i], sim.loop) }
  })

/** What a prop looks like from a beat on. */
export interface Look extends ResolvedProp {
  from: number
}

const isFlight = (s: Segment): s is FlightSeg => s.kind === 'flight'

/**
 * What a ball looks like through the acts of a run, in order. A change waits
 * for the prop: it is thrown the new way from its first throw in the act,
 * and becomes another prop at the top of it, away from the hands. A prop
 * half turns have left held by its other end is first thrown the old way
 * again, which brings it back.
 */
export function looksOf(acts: readonly Act[], ball: Ball, segs: Segment[], loop: Sim['loop']) {
  // a prop thrown in later comes as the act it is first juggled in has it
  const thrownIn = segs.length > 0 && isFlight(segs[0]) && segs[0].hand === undefined
  const joins = thrownIn ? (segs[1]?.t1 ?? segs[0].t1) + 1e-6 : -Infinity
  const first = Math.max(
    0,
    acts.findLastIndex((a) => a.beat <= joins),
  )
  // the looks of one kind of prop share their motion, which has all their spins
  type Kind = { segs: Segment[]; spin?: Spin; later: { from: number; spin?: Spin }[] }
  const looks: (Omit<Look, 'motion'> & { kind: Kind; spin?: Spin })[] = []
  const motionOf = (type: PropType, k: Kind) => propMotion(type, k.spin, k.segs, loop, k.later)
  for (const act of acts.slice(first)) {
    const next = styleOf(act.prop, ball)
    const last = looks[looks.length - 1]
    if (!last) {
      looks.push({ from: -Infinity, ...next, kind: { segs, spin: next.spin, later: [] } })
      continue
    }
    const turns = JSON.stringify(next.spin) !== JSON.stringify(last.spin)
    if (next.type === last.type && next.color === last.color && !turns) continue
    const motion = turns || next.type !== last.type ? motionOf(last.type, last.kind) : null
    const throwIn = segs.find(
      (s): s is FlightSeg =>
        isFlight(s) && s.t0 >= act.beat - 1e-6 && !(motion && heldEnd(motion, s)),
    )
    const from = throwIn ? (throwIn.t0 + throwIn.t1) / 2 : act.beat
    if (next.type !== last.type) {
      const own = segs.filter((s) => s.t0 >= (throwIn?.t0 ?? act.beat))
      looks.push({ from, ...next, kind: { segs: own, spin: next.spin, later: [] } })
    } else {
      if (turns) last.kind.later.push({ from: throwIn?.t0 ?? act.beat, spin: next.spin })
      looks.push({ from, ...next, kind: last.kind })
    }
  }
  const motions = new Map(looks.map((l) => [l.kind, motionOf(l.type, l.kind)]))
  return looks.map(({ from, type, color, kind }): Look => {
    return { from, type, color, motion: motions.get(kind)! }
  })
}

/** Change shape in flight. Grow the new model through the old one around a shared centre. */
export function blendAt(looks: readonly Look[], beat: number) {
  const span = 0.62
  for (let i = 1; i < looks.length; i++) {
    const from = looks[i - 1],
      to = looks[i]
    const t = (beat - to.from) / span
    if (Math.abs(t) >= 1 || from.type === to.type) continue
    const u = (t + 1) / 2
    const mix = u * u * (3 - 2 * u)
    return { from, to, mix }
  }
  return null
}
