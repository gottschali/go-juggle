import {
  choreoSlotOf,
  parseAnchor,
  type AnimationSpec,
  type EventChoreo,
  type Op,
  type ResolvedEvent,
  type Rule,
  type SimInput,
  type Vec3,
} from '@gojuggle/animator-core'
import { LIBRARY } from '@gojuggle/animator-presets'
import type { ChoreoPointRef } from '@gojuggle/animator-react'

// The choreography editor's handles where the animation puts the points,
// not where the movement alone has them: a move on chosen throws (a trick
// rule) can set a catch or a way of its own, and a point of the movement
// follows the ends a move shifts (ADR 0015, the ways follow their ends).
// Each handle says what a drag of it changes: a point of the movement,
// stored back by the shift the rules give it, or the op of the move that
// set it, whose place it rewrites.

type PointKind = ChoreoPointRef['kind']

/** What dragging a handle changes. */
export type HandleTarget =
  | {
      kind: 'movement'
      ref: ChoreoPointRef
      /** Where the rules put the point, less where the movement has it. */
      shift: Vec3
    }
  | {
      kind: 'rule'
      /** The trick rule's index in its rules. */
      rule: number
      /** Its op that set the point. */
      op: number
      hand: number
      /** Where the rules after it put the point, less where the op does. */
      shift: Vec3
    }

export interface EditorHandle {
  id: string
  kind: PointKind
  hand: number
  /** Where the animation has the point. */
  pos: Vec3
  target: HandleTarget
}

/** One event of a hand, picked on the timeline: its throw's sim beat. */
export interface EventFocus {
  hand: number
  beat: number
}

const mod = (a: number, n: number) => ((a % n) + n) % n
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
/** A rule's place in the hand's frame (x outward, hand 1's mirrored) to the world's, and back. */
const handFrame = (v: Vec3, hand: number): Vec3 => (hand === 1 ? [-v[0], v[1], v[2]] : v)

export const pointId = (r: ChoreoPointRef) => `${r.hand}:${r.slot}:${r.kind}:${r.index}`

/** The point a place op puts, in the hand's frame; null for one measured from something that moves. */
function opPlace(op: Op): Vec3 | null {
  if (op.op !== 'place' && op.op !== 'via') return null
  if ('rel' in op && op.rel) return null
  if ('v' in op) return op.v
  return LIBRARY[op.position]?.position ?? null
}

/**
 * Which op of trick rule `rule` set the value at `key` (cat, thr, or a via's
 * `dwell@t` / `empty@t`): its last place or via at that anchor. Null where
 * the rule can't be rewritten by a drag (a library move, a relative point).
 */
function settingOp(rule: Rule, key: string): number | null {
  const anchor = key === 'cat' ? 'catch' : key === 'thr' ? 'throw' : key
  const at = parseAnchor(rule.at)
  const want = parseAnchor(anchor as Rule['at'])
  const same =
    typeof at === 'string' || typeof want === 'string'
      ? at === want
      : !!at && !!want && at.part === want.part && Math.abs(at.t - want.t) < 1e-9
  if (!same || rule.mods?.length) return null
  for (let i = (rule.ops?.length ?? 0) - 1; i >= 0; i--) {
    if (opPlace(rule.ops![i])) return i
  }
  return null
}

/**
 * The handles of the events to show: the picked one alone, else one event
 * for each slot of the movement (the first that plays it), and every event
 * whose points a trick rule sets, so a move's catch has a handle wherever
 * it is. `docRules` is the length of the compiled doc's rules, of which the
 * trick's own are the last `rules.length`; the movement is its first.
 */
export function editorHandles(
  doc: EventChoreo,
  spec: AnimationSpec,
  input: SimInput,
  rules: Rule[],
  docRules: number,
  focus: EventFocus | null,
): EditorHandle[] {
  const firstTrick = docRules - rules.length
  const out = new Map<string, EditorHandle>()
  const shown = new Set<string>()
  spec.events.forEach((events, hand) => {
    for (const e of events) {
      const slot = choreoSlotOf(doc, input, hand, e.beat)
      const picked = focus
        ? focus.hand === hand && mod(e.beat - focus.beat, spec.cycle) === 0
        : !shown.has(`${hand}:${slot}`)
      if (focus && !picked) continue
      if (picked) shown.add(`${hand}:${slot}`)
      for (const h of eventHandles(doc, e, hand, slot, rules, firstTrick)) {
        if (h.target.kind === 'movement' && !picked) continue
        if (!out.has(h.id)) out.set(h.id, h)
      }
    }
  })
  return [...out.values()]
}

/** The handles of one resolved event. */
function eventHandles(
  doc: EventChoreo,
  e: ResolvedEvent,
  hand: number,
  slot: number,
  rules: Rule[],
  firstTrick: number,
): EditorHandle[] {
  const stored = doc.events[hand]?.[slot]
  if (!stored) return []
  const handles: EditorHandle[] = []
  const point = (kind: PointKind, key: string, pos: Vec3, index: number, own: Vec3 | undefined) => {
    const ref = e.from[key]
    if (ref === undefined || ref === 'default') return
    if (ref[0] === 0 && own) {
      const r: ChoreoPointRef = { hand, slot, kind, index }
      handles.push({
        id: pointId(r),
        kind,
        hand,
        pos,
        target: { kind: 'movement', ref: r, shift: sub(pos, own) },
      })
      return
    }
    const ri = ref[0] - firstTrick
    if (ri < 0 || ref.length !== 1 || !rules[ri]) return
    const op = settingOp(rules[ri], key)
    if (op === null) return
    const placed = handFrame(opPlace(rules[ri].ops![op])!, hand)
    handles.push({
      id: `rule:${ri}:${hand}:${e.beat}:${key}`,
      kind,
      hand,
      pos,
      target: { kind: 'rule', rule: ri, op, hand, shift: sub(pos, placed) },
    })
  }
  point('cat', 'cat', e.cat, 0, stored.cat)
  point('thr', 'thr', e.thr, 0, stored.thr)
  for (const [part, list, ts] of [
    ['carryVia', e.carryVia, e.carryT],
    ['emptyVia', e.emptyVia, e.emptyT],
  ] as const) {
    const vias = stored[part]
    list.forEach((pos, i) => {
      const t = ts?.[i]
      if (t === undefined) return
      // the movement's vias sit at (k + 1) / (n + 1) of their part
      const k = Math.round(t * (vias.length + 1)) - 1
      point(part, `${part === 'carryVia' ? 'dwell' : 'empty'}@${t}`, pos, k, vias[k])
    })
  }
  return handles
}

/** A handle dragged to `pos`: the movement or the rules as they are then. */
export function moveHandle(
  h: EditorHandle,
  pos: Vec3,
  doc: EventChoreo,
  rules: Rule[],
  withPoint: (doc: EventChoreo, ref: ChoreoPointRef, pos: Vec3) => EventChoreo,
): { doc: EventChoreo; ref: ChoreoPointRef } | { rules: Rule[] } {
  const t = h.target
  if (t.kind === 'movement') return { doc: withPoint(doc, t.ref, sub(pos, t.shift)), ref: t.ref }
  const v = handFrame(sub(pos, t.shift), t.hand)
  const rounded = v.map((c) => Math.round(c * 10) / 10) as Vec3
  return {
    rules: rules.map((r, i) =>
      i !== t.rule
        ? r
        : {
            ...r,
            ops: r.ops!.map((o, j) =>
              j === t.op && (o.op === 'place' || o.op === 'via') ? { op: o.op, v: rounded } : o,
            ),
          },
    ),
  }
}

const dist2 = (a: Vec3, b: Vec3) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
function toSegment2(p: Vec3, a: Vec3, b: Vec3): number {
  const ab = sub(b, a)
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
 * A way's points as the movement stores them, with one added where the
 * animation passes `pos`: the points sit at even fractions of the way
 * ((k + 1) / (n + 1)) and follow its ends as far as they are near each, so
 * a point more moves the others' fractions; each is stored again to play
 * where it did. `ends` are the way's ends in the movement, `played` where
 * the animation has them. Returns the new points and the added one's index.
 */
export function withPlayedVia(
  pos: Vec3,
  vias: Vec3[],
  ends: { from: Vec3; to: Vec3 },
  played: { from: Vec3; to: Vec3 },
): { index: number; vias: Vec3[] } {
  const a = sub(played.from, ends.from)
  const b = sub(played.to, ends.to)
  const shift = (k: number, n: number): Vec3 => {
    const t = (k + 1) / (n + 1)
    return add(a.map((c) => c * (1 - t)) as Vec3, b.map((c) => c * t) as Vec3)
  }
  const shown = vias.map((v, k) => add(v, shift(k, vias.length)))
  const pts = [played.from, ...shown, played.to]
  let index = 0
  for (let k = 1; k < pts.length - 1; k++) {
    if (toSegment2(pos, pts[k], pts[k + 1]) < toSegment2(pos, pts[index], pts[index + 1])) index = k
  }
  const next = [...shown.slice(0, index), pos, ...shown.slice(index)]
  return { index, vias: next.map((p, k) => sub(p, shift(k, next.length))) }
}
