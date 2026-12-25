import { BODY } from './body'
import type { EventChoreo } from './eventChoreo'
import { eventsFromChoreo, slotTimes, timesFit, viaTimes } from './eventChoreo'
import { lcm } from './math'
import type { HandStyle } from './pose'
import { slotBeats, type MultiplexStyle, type ThrowStyles } from './sim'
import type { ChoreoEvent, ChoreoFn, SimInput, SimThrow, Vec3 } from './types'

// The choreography model of doc/adr/0015-choreography-model.md: a document
// of rules (ChoreoDoc), the library its rules refer to, and the spec they
// compile to for a pattern (AnimationSpec), which is all buildSim reads.
//
// Built so far: selectors, the precedence of narrower and later rules,
// place / via / offset / pose / multiplex / transform ops at the anchors of
// an event, library entries applied by reference (and the doc's own defs),
// and named positions. Not yet: parameters, the wider hand pose, elbows,
// the root track, timed via points (keys keep their order, the spline still
// spaces them), the compiler's defaults and the avoidance pass.

/**
 * Which events a rule applies to: every field set must match. `beat` counts
 * a hand's slots the way the presets do (choreoBeat in sim.ts: a sync
 * pattern's left hand on the odd beat after its throw), so a style's
 * per-beat rules mean the same on async and sync patterns; `event` counts
 * the sim's own beats, as today's per-throw keys (throwKey) do. On an async
 * pattern of the plain beat the two are the same.
 */
export interface Selector {
  /** 0 right, 1 left, as in SimThrow. */
  hand?: 0 | 1
  /** Passing; one juggler for now. */
  juggler?: number
  /** The height (in the pattern's beats) of the throw this event makes. */
  height?: number
  /** Whether that throw goes to the other hand. */
  crossing?: boolean
  /** Whether that throw is written tossed (2T), not held (2). */
  tossed?: boolean
  /** Which of a multiplex's throws. */
  index?: number
  /** The throws one prop makes, as the sim numbers the props. */
  prop?: number
  /**
   * The throw the event catches, where `height` and `crossing` are the one
   * it makes: `{ caught: { height: 4, crossing: true } }` is every event
   * that catches a 4x, as a crossunder's catch on the far side. An event
   * that catches several (a multiplex gathered) matches when one does.
   */
  caught?: { height?: number; crossing?: boolean; tossed?: boolean }
  /**
   * Whether the event throws several props at once (a multiplex) or one:
   * `{ multiplex: false }` is the lone 4 of (4,0)([44],[44]).
   */
  multiplex?: boolean
  /** A beat of the pattern, as the presets count them. */
  beat?: { period: number; i: number }
  /** One event in a cycle of the sim's beats. */
  event?: { cycle: number; i: number }
}

/**
 * Where in a hand's event: its catch, its throw, or a fraction of the dwell
 * or of the empty way after the throw (`dwell@0.5`), written as a string so
 * that it is one value on the wire.
 */
export type Anchor = 'catch' | 'throw' | `dwell@${number}` | `empty@${number}`

/** An anchor taken apart: a catch, a throw, or a part and a fraction of it. */
export function parseAnchor(
  at: Anchor | undefined,
): 'catch' | 'throw' | { part: 'dwell' | 'empty'; t: number } | null {
  if (at === 'catch' || at === 'throw') return at
  const m = /^(dwell|empty)@([0-9.]+)$/.exec(at ?? '')
  if (!m) return null
  const t = Number(m[2])
  return t >= 0 && t <= 1 ? { part: m[1] as 'dwell' | 'empty', t } : null
}

/**
 * What a rule does. Positions are in the body's frame with x measured
 * outward for the hand (hand 1's x mirrored), so one rule serves both hands.
 * A string names a library position.
 */
export type Op =
  /** Added to the position at the anchor, as the rules before left it: out, forward, up. */
  | { op: 'offset'; v: Vec3; by?: string }
  /**
   * The position at the anchor; a point the hand passes at a dwell or empty
   * one (place and via are the same there): a point, or a library position
   * by name.
   */
  | { op: 'place' | 'via'; v: Vec3; rel?: Rel }
  | { op: 'place' | 'via'; position: string; rel?: Rel }
  /** How the hand is held at a catch or throw anchor. */
  | { op: 'pose'; pose: HandStyle }
  /** How this throw sits in the hand with the others of a multiplex. */
  | { op: 'multiplex'; style: MultiplexStyle }
  /** Rewrites what the rules before it produced, for the events it selects. */
  | { op: 'transform'; kind: 'reverse' | 'crossed' | 'mirror' }
  /** Whether this hand's arm goes over or under the other where they cross in this event. */
  | { op: 'elbow'; elbow: Elbow }
  /**
   * A loop in the hand's way, at a dwell or empty anchor: from where that
   * part starts (the catch, or the throw) up round a circle of `radius` cm
   * and back, turning `outward` (out at the top, in at the bottom, in the
   * hand's own frame) or `inward`. It takes the part's via points.
   */
  | { op: 'circle'; radius: number; turn: 'outward' | 'inward'; by?: string; round?: Rel }
  /** At a catch: the hand catches where the prop stops rising, at the top of its flight (buildSim works out where). */
  | { op: 'peak' }
  /**
   * Which way this throw's flight passes another it would meet in the air
   * (two crossing at once, a wimpy cross): in `depth`, one in front of the
   * other (buildSim's default), or in `height`, one above the other.
   */
  | { op: 'part'; axis: PartAxis }
  /**
   * Leaves out one of the engine's defaults for the events it selects (see
   * EngineDefault): the hand catches where the rules put it.
   */
  | { op: 'nodefault'; default: EngineDefault }
  /**
   * How long the hand holds before it throws, in the pattern's beats: the
   * events it selects catch that long before their throw, in place of the
   * animation's dwell. buildSim keeps it a quarter beat short of what the
   * landing throw leaves (a dwell-clamped warning where it can't).
   */
  | { op: 'dwell'; beats: number }

/**
 * What the engine does where no rule says otherwise (ADR 0015, the paths
 * no rule sets), each recorded on the events it changed:
 * - `handoff`: a 1 thrown with the arms crossed is handed over, the
 *   catching hand reaching to the throwing one (handOffs).
 * - `splitcatch`: a prop a split multiplex throws back to its own hand is
 *   caught near where it left (splitSelfCatches).
 */
export type EngineDefault = 'handoff' | 'splitcatch'
export const ENGINE_DEFAULTS: readonly EngineDefault[] = ['handoff', 'splitcatch']

/**
 * What a point is measured from, where it is not the body: buildSim finds
 * where that is at the point's moment and adds the point to it, in the
 * hand's mirrored frame (out, forward, up).
 * - `otherHand`: the other hand, as to hand a prop over.
 * - `prop`: the prop of this event, the one it catches and throws; after
 *   the throw, in the air.
 * - `otherProp`: the prop the other hand threw last before that moment,
 *   usually in the air: what Peter's Shuffle's 2 circles round.
 * They are found on the pattern as the rules place it without them, so a
 * point measured from another such point takes where that one would have
 * been.
 */
export type Rel = 'otherHand' | 'prop' | 'otherProp'

export const RELS: readonly Rel[] = ['otherHand', 'prop', 'otherProp']

/**
 * Over or under the other arm where they cross. `throwing` is over while
 * this hand is the next of the two to throw and under once the other is,
 * switching at each throw: the arms of the Frantic Cascade, the thrower
 * above and the catcher below. `switch`: at this event's throw the other
 * arm goes on top, and stays there until the next switch (buildSim makes
 * the loop two cycles where a cycle has an odd number of them).
 */
export type Elbow = 'over' | 'under' | 'throwing' | 'switch'

/** How two flights that would meet pass each other: one in front of the other, or above it. */
export type PartAxis = 'depth' | 'height'

/** A library entry (or one of the doc's defs) applied at the rule's selector. */
export interface ModRef {
  id: string
  v?: number
  /** Values for the entry's parameters; one left out is the entry's default. */
  params?: Record<string, string | number>
}

export interface Rule {
  select: Selector
  at?: Anchor
  ops?: Op[]
  mods?: ModRef[]
  /** In a library entry: applies only where the entry's choice parameters have these values. */
  when?: Record<string, string>
}

/** What a trick stores: its rules, and the entries of other people it uses, copied in. */
export interface ChoreoDoc {
  version: 1
  rules: Rule[]
  defs?: Record<string, Rule[]>
}

/** A library entry: a style or modifier (rules) or a named position. */
export interface LibraryEntry {
  label: string
  note?: string
  rules?: Rule[]
  /** For a named position: where it is, in the mirrored frame. */
  position?: Vec3
  /**
   * What a rule that applies the entry may set: a choice its rules pick by
   * (`when`), or a number an op scales by (`by`).
   */
  params?: Record<string, Param>
}

/** A library entry's parameter, with the value it has when a reference leaves it out. */
export type Param =
  | { kind: 'choice'; default: string; options: string[] }
  | { kind: 'number'; default: number; min?: number; max?: number }

export type Library = Record<string, LibraryEntry>

/** Where a value came from: the path of rule indexes through the doc and the entries it applied, or the default. */
export type RuleRef = number[] | 'default'

/** One event of a hand, every value resolved, in the body's frame (x absolute). */
export interface ResolvedEvent {
  /** Its sim beat, in 0 to the spec's cycle. */
  beat: number
  cat: Vec3
  thr: Vec3
  /** The points it passes holding its props, then empty after the throw, in order. */
  carryVia: Vec3[]
  emptyVia: Vec3[]
  catchPose: HandStyle
  throwPose: HandStyle
  /** By the index of the throw in a multiplex. */
  multiplex: MultiplexStyle[]
  /** Over or under the other arm where they cross during this event; buildSim decides when unset. */
  elbow?: Elbow
  /** The hand catches where the prop stops rising: buildSim raises the catch to the top of its flight. */
  catchAtPeak?: true
  /** How the throw passes another it would meet in the air; buildSim parts them in depth when unset. */
  part?: PartAxis
  /** How long before its throw it catches, in the pattern's beats; the animation's dwell when unset. */
  dwell?: number
  /** The engine's defaults applied to it (EngineDefault), where a rule did not leave them out. */
  defaults?: EngineDefault[]
  /** When each of carryVia and emptyVia is passed, as the fraction of its part its anchor says. */
  carryT?: number[]
  emptyT?: number[]
  /**
   * Points measured from something that moves (Rel): `v` is the offset from
   * it, in the world's frame; the point's own value above is where it would
   * be without, which buildSim replaces.
   */
  relative?: RelativePoint[]
  /** What set each value: cat, thr, catchPose, throwPose, elbow, catchAtPeak, part, dwell, nodefault, a via as `dwell@t` or `empty@t`. */
  from: Record<string, RuleRef>
  /** The rules that moved a value by an offset after it was set, by the same keys as `from`. */
  movedBy?: Record<string, RuleRef[]>
}

/** A point of a resolved event measured from something that moves. */
export interface RelativePoint {
  point: 'cat' | 'thr' | 'carryVia' | 'emptyVia'
  /** Which via, for carryVia and emptyVia. */
  i?: number
  /** Its anchor's fraction of its part, for a via. */
  t?: number
  to: Rel
  v: Vec3
}

export interface AnimationSpec {
  /** The beats of the presets' count until the rules repeat (even). */
  period: number
  /** Sim beats until every value repeats: events[hand] covers 0 to cycle. */
  cycle: number
  /**
   * Sim beats until the event rules (and those by prop) repeat, 1 if there
   * are none: part of how long the hands' paths take to repeat.
   */
  eventCycle: number
  events: [ResolvedEvent[], ResolvedEvent[]]
  /** The events of the input's entry, at their negative beats. */
  entry?: [ResolvedEvent[], ResolvedEvent[]]
  /** Rules that could not be applied (an unknown entry, an op at an anchor it has no meaning at). */
  problems: string[]
}

// ---------------------------------------------------------------------------
// Flattening: a doc's rules with the entries they apply expanded in place.

interface Step {
  /** The selector of the rule at each level of nesting, outermost first. */
  chain: Selector[]
  path: number[]
  rule: Rule
  /** Written in the doc (its rules or its defs), not taken from the library. */
  own: boolean
}

function flatten(doc: ChoreoDoc, library: Library, problems: string[]): Step[] {
  const steps: Step[] = []
  const walk = (
    rules: Rule[],
    chain: Selector[],
    path: number[],
    seen: string[],
    own: boolean,
    params: Record<string, string | number>,
  ) => {
    rules.forEach((rule, i) => {
      // a rule of an entry for other values of its choices
      if (rule.when && Object.entries(rule.when).some(([k, v]) => params[k] !== v)) return
      const c = [...chain, rule.select]
      const p = [...path, i]
      if (rule.ops?.length) {
        steps.push({ chain: c, path: p, rule: { ...rule, ops: scaled(rule.ops, params) }, own })
      }
      rule.mods?.forEach((ref, j) => {
        const def = doc.defs?.[ref.id]
        const entry = def ? undefined : library[ref.id]
        const rulesOf = def ?? entry?.rules
        if (!rulesOf) return problems.push(`unknown entry: ${ref.id}`)
        if (seen.includes(ref.id)) return problems.push(`entry applies itself: ${ref.id}`)
        // a rule's ops go before the entries it applies; each entry is one level deeper
        walk(
          rulesOf,
          c,
          [...p, j],
          [...seen, ref.id],
          own && def !== undefined,
          paramsOf(ref, entry?.params ?? {}),
        )
      })
    })
  }
  // The values of an entry's parameters for one reference: its own, within
  // bounds, else the default.
  const paramsOf = (ref: ModRef, declared: Record<string, Param>) => {
    const out: Record<string, string | number> = {}
    for (const [k, d] of Object.entries(declared)) {
      const v = ref.params?.[k]
      if (d.kind === 'choice') {
        const ok = typeof v === 'string' && d.options.includes(v)
        if (v !== undefined && !ok)
          problems.push(`${ref.id}: ${k} is one of ${d.options.join(', ')}`)
        out[k] = ok ? v : d.default
      } else {
        const ok = typeof v === 'number' && Number.isFinite(v)
        if (v !== undefined && !ok) problems.push(`${ref.id}: ${k} is a number`)
        out[k] = ok ? Math.min(d.max ?? Infinity, Math.max(d.min ?? -Infinity, v)) : d.default
      }
    }
    for (const k of Object.keys(ref.params ?? {})) {
      if (!(k in declared)) problems.push(`${ref.id} has no parameter ${k}`)
    }
    return out
  }
  // ops scaled by the numeric parameter they name
  const scaled = (ops: Op[], params: Record<string, string | number>): Op[] =>
    ops.map((op) => {
      if (!('by' in op) || op.by === undefined) return op
      const k = params[op.by]
      if (typeof k !== 'number') {
        problems.push(`no number parameter ${op.by}`)
        return op
      }
      if (op.op === 'offset') return { ...op, v: [op.v[0] * k, op.v[1] * k, op.v[2] * k] }
      return { ...op, radius: op.radius * k }
    })
  walk(doc.rules, [], [], [], true, {})
  return steps
}

/** The beats a doc's per-beat rules repeat after (even), and the sim beats its event rules do. */
function periodsOf(steps: Step[], fullPeriod: number) {
  let period = 2
  let eventCycle = 1
  for (const { chain } of steps) {
    for (const s of chain) {
      if (s.beat) period = lcm(period, Math.max(1, Math.round(s.beat.period)))
      if (s.event) eventCycle = lcm(eventCycle, Math.max(1, Math.round(s.event.cycle)))
      if (s.prop !== undefined) eventCycle = lcm(eventCycle, fullPeriod)
    }
  }
  return { period, eventCycle }
}

// ---------------------------------------------------------------------------
// Matching and precedence.

/** What a selector is matched against: one throw of a hand's event. */
interface Ctx {
  hand: number
  /** The sim beat. */
  beat: number
  /** The beat the presets count (sim.ts' choreoBeat). */
  slotBeat: number
  /** The throw's, undefined where there is none to look at. */
  height?: number
  crossing?: boolean
  tossed?: boolean
  index?: number
  prop?: number
  /** The throws landing in this event: height (the pattern's beats), whether each crossed, and was tossed. */
  caught?: { height: number; crossing: boolean; tossed: boolean }[]
  /** How many props the event throws. */
  throws?: number
  /** The hand's next event, whose catch ends this one's empty way. */
  next?: Ctx
}

const mod = (a: number, n: number) => ((a % n) + n) % n

function matches(s: Selector, c: Ctx): boolean {
  if (s.hand !== undefined && s.hand !== c.hand) return false
  if (s.juggler !== undefined && s.juggler !== 0) return false
  if (s.height !== undefined && s.height !== c.height) return false
  if (s.crossing !== undefined && s.crossing !== c.crossing) return false
  if (s.tossed !== undefined && s.tossed !== (c.tossed ?? false)) return false
  if (s.index !== undefined && s.index !== c.index) return false
  if (s.prop !== undefined && s.prop !== c.prop) return false
  if (s.multiplex !== undefined && s.multiplex !== (c.throws ?? 1) > 1) return false
  if (s.caught) {
    const { height, crossing, tossed } = s.caught
    const hit = (c.caught ?? []).some(
      (t) =>
        (height === undefined || t.height === height) &&
        (crossing === undefined || t.crossing === crossing) &&
        (tossed === undefined || t.tossed === tossed),
    )
    if (!hit) return false
  }
  if (s.beat && mod(c.slotBeat, s.beat.period) !== mod(s.beat.i, s.beat.period)) return false
  if (s.event && mod(c.beat, s.event.cycle) !== mod(s.event.i, s.event.cycle)) return false
  return true
}

const FIELDS = [
  'hand',
  'juggler',
  'height',
  'crossing',
  'tossed',
  'index',
  'prop',
  'caught',
  'multiplex',
  'beat',
  'event',
] as const

const sameField = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Whether a is narrower than b, from the fields alone: an event selector is
 * narrower than any without one; otherwise a sets every field b sets, to the
 * same value, and more.
 */
export function narrower(a: Selector, b: Selector): boolean {
  if (a.event && !b.event) return true
  if (b.event && !a.event) return false
  const setA = FIELDS.filter((f) => a[f] !== undefined)
  const setB = FIELDS.filter((f) => b[f] !== undefined)
  return setB.every((f) => setA.includes(f) && sameField(a[f], b[f])) && setA.length > setB.length
}

/** A value and the rule that set it. */
interface Held<T> {
  v: T
  /** The setting step's chain and path, to compare with the next rule that sets it. */
  chain: Selector[]
  path: RuleRef
  /** Set by a rule of the doc's own, which the compiler's defaults leave alone. */
  own?: boolean
  /** For a point: the rules that moved it by an offset after it was set, in order (the provenance offsets leave out). */
  movedBy?: RuleRef[]
  /** For a point: measured from what moves, by `v` in the mirrored frame; the held `v` is where it would be without. */
  rel?: { to: Rel; v: Vec3 }
}

/**
 * Whether a later step replaces what `cur` set. They compete in the list
 * where their paths part: the narrower selector there wins, else the later.
 */
function replaces(next: Step, cur: Held<unknown>): boolean {
  if (cur.path === 'default') return true
  // A path alternates a rule's index in its list and the index of the entry
  // it applies: [rule, entry, rule inside it, entry, ...].
  const p = cur.path
  let k = 0
  while (k < p.length && k < next.path.length && p[k] === next.path[k]) k++
  // the same rule, one inside the other, or two entries one rule applies: the later wins
  if (k >= p.length || k >= next.path.length || k % 2 === 1) return true
  return !narrower(cur.chain[k / 2], next.chain[k / 2])
}

// ---------------------------------------------------------------------------
// Resolving one throw's event.

/**
 * A via point of a part of the event. `frame` is where the part's two ends
 * were when the rule that set it was done (the catch and throw for the
 * dwell, the throw and the next catch for the empty way): where a later
 * rule moves an end, the point moves with it, by as much of that as its `t`
 * is near that end. So a style's ways follow a move that changes a catch or
 * a throw, the way into a moved catch too, instead of passing where the
 * style had them.
 */
interface Key {
  part: 'dwell' | 'empty'
  t: number
  set: Held<Vec3>
  frame?: [Vec3, Vec3]
}

interface State {
  cat: Held<Vec3>
  thr: Held<Vec3>
  /** Vias by part and t. */
  keys: Map<string, Key>
  catchPose: Held<HandStyle>
  throwPose: Held<HandStyle>
  multiplex: Held<MultiplexStyle>
  elbow: Held<Elbow | undefined>
  peak: Held<boolean>
  part: Held<PartAxis | undefined>
  /** Its own dwell, in the pattern's beats; undefined for the animation's. */
  dwell: Held<number | undefined>
  /** The engine's defaults a rule left out for this event. */
  off: Held<EngineDefault[]>
}

/** How many parts a circle op's loop has: its points are the ones between. */
const CIRCLE_KEYS = 5

/** How much of the width between its catch and throw a hand keeps with the arms crossed. */
export const CROSSED_WIDTH = 0.6

const outward = (hand: number) => (hand === 0 ? 1 : -1)
const mirrorX = (p: Vec3, hand: number): Vec3 => [p[0] * outward(hand), p[1], p[2]]
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const keyOf = (part: string, t: number) => `${part}@${t}`

function initial(hand: number): State {
  const home = mirrorX(BODY.handHome[hand], hand)
  const d = <T>(v: T): Held<T> => ({ v, chain: [], path: 'default' })
  return {
    cat: d(home),
    thr: d(home),
    keys: new Map(),
    catchPose: d('normal'),
    throwPose: d('normal'),
    multiplex: d('stacked'),
    elbow: d(undefined),
    peak: d(false),
    part: d(undefined),
    dwell: d(undefined),
    off: d([]),
  }
}

const cloneState = (s: State): State => ({ ...s, keys: new Map(s.keys) })

class Resolver {
  private memo = new Map<string, State>()
  private steps: Step[]
  private library: Library
  private problems: string[]

  constructor(steps: Step[], library: Library, problems: string[]) {
    this.steps = steps
    this.library = library
    this.problems = problems
  }

  /**
   * The state of ctx's event after the first n steps. `framed`: its vias
   * take their frames (Key) at the end of each of the doc's rules; off,
   * the state as the rules leave it, all an end needs.
   */
  stateAt(ctx: Ctx, n = this.steps.length, framed = true): State {
    const key = `${framed ? 'f' : 'p'}|${n}|${ctx.hand}|${ctx.beat}|${ctx.slotBeat}|${ctx.index}`
    const hit = this.memo.get(key)
    if (hit) return hit
    let s = initial(ctx.hand)
    for (let i = 0; i < n; i++) {
      const step = this.steps[i]
      if (framed && i > 0 && step.path[0] !== this.steps[i - 1].path[0]) s = this.frame(s, ctx, i)
      if (!step.chain.every((sel) => matches(sel, ctx))) continue
      s = this.apply(s, step, ctx, i, framed)
    }
    this.memo.set(key, s)
    return s
  }

  /** The vias without a frame given one: the ends as they are after the first n steps. */
  private frame(s: State, ctx: Ctx, n: number): State {
    let out: State | null = null
    for (const [k, key] of s.keys) {
      // a point measured from what moves follows that instead
      if (key.frame || key.set.rel) continue
      const frame: [Vec3, Vec3] | null =
        key.part === 'dwell'
          ? [s.cat.v, s.thr.v]
          : ctx.next
            ? [s.thr.v, this.stateAt(ctx.next, n, false).cat.v]
            : null
      if (!frame) continue
      out ??= cloneState(s)
      out.keys.set(k, { ...key, frame })
    }
    return out ?? s
  }

  private position(op: { v: Vec3 } | { position: string }): Vec3 | null {
    if ('v' in op) return op.v
    const p = this.library[op.position]?.position
    if (!p) this.problems.push(`unknown position: ${op.position}`)
    return p ?? null
  }

  private apply(prev: State, step: Step, ctx: Ctx, i: number, framed: boolean): State {
    const s = cloneState(prev)
    const at = parseAnchor(step.rule.at)
    if (step.rule.at !== undefined && !at) this.problems.push(`not an anchor: ${step.rule.at}`)
    const set = <T>(cur: Held<T>, v: T): Held<T> =>
      replaces(step, cur) ? { v, chain: step.chain, path: step.path, own: step.own } : cur
    for (const op of step.rule.ops ?? []) {
      switch (op.op) {
        case 'place':
        case 'via': {
          const v = this.position(op)
          if (!v || !at) break
          // measured from what moves: the point keeps where it was until buildSim finds where that is
          const rel = op.rel && { to: op.rel, v }
          const placed = (cur: Held<Vec3>): Held<Vec3> => {
            const next = set(cur, rel ? cur.v : v)
            if (next === cur) return cur
            return rel ? { ...next, rel } : next
          }
          if (at === 'catch') s.cat = placed(s.cat)
          else if (at === 'throw') s.thr = placed(s.thr)
          else {
            const k = keyOf(at.part, at.t)
            const cur = s.keys.get(k)
            const base = at.part === 'dwell' ? s.cat.v : s.thr.v
            const next = cur
              ? placed(cur.set)
              : {
                  v: rel ? base : v,
                  chain: step.chain,
                  path: step.path,
                  own: step.own,
                  ...(rel && { rel }),
                }
            // a point that stays keeps its frame; a new one takes one when its rule is done
            const frame = next === cur?.set ? cur.frame : undefined
            s.keys.set(k, { part: at.part, t: at.t, set: next, ...(frame && { frame }) })
          }
          break
        }
        case 'offset': {
          if (!at) break
          // a point measured from what moves moves from it
          const moved = (h: Held<Vec3>): Held<Vec3> => ({
            ...h,
            v: add(h.v, op.v),
            ...(h.rel && { rel: { ...h.rel, v: add(h.rel.v, op.v) } }),
            movedBy: [...(h.movedBy ?? []), step.path],
          })
          if (at === 'catch') s.cat = moved(s.cat)
          else if (at === 'throw') s.thr = moved(s.thr)
          else {
            const k = keyOf(at.part, at.t)
            const cur = s.keys.get(k)
            if (cur) s.keys.set(k, { ...cur, set: moved(cur.set) })
          }
          break
        }
        case 'pose':
          if (at === 'catch') s.catchPose = set(s.catchPose, op.pose)
          else if (at === 'throw') s.throwPose = set(s.throwPose, op.pose)
          else this.problems.push(`a pose needs a catch or throw anchor (${step.path.join('.')})`)
          break
        case 'multiplex':
          s.multiplex = set(s.multiplex, op.style)
          break
        case 'elbow':
          s.elbow = set(s.elbow, op.elbow)
          break
        case 'part':
          s.part = set(s.part, op.axis)
          break
        case 'dwell':
          if (op.beats > 0) s.dwell = set(s.dwell, op.beats)
          else this.problems.push(`a dwell needs a length above 0 (${step.path.join('.')})`)
          break
        case 'nodefault':
          if (!s.off.v.includes(op.default)) s.off = set(s.off, [...s.off.v, op.default])
          break
        case 'peak':
          if (at === 'catch') s.peak = set(s.peak, true)
          else this.problems.push(`a peak catch needs the catch anchor (${step.path.join('.')})`)
          break
        case 'circle': {
          if (!at || typeof at === 'string') {
            this.problems.push(`a circle needs a dwell or empty anchor (${step.path.join('.')})`)
            break
          }
          // round a centre above where the part starts, starting at its
          // bottom and moving in (outward) or out (inward) from there
          const from = at.part === 'dwell' ? s.cat.v : s.thr.v
          const r = op.radius
          const turn = op.turn === 'outward' ? -1 : 1
          for (const [k, v] of s.keys) if (v.part === at.part) s.keys.delete(k)
          for (let i = 1; i < CIRCLE_KEYS; i++) {
            const a = (2 * Math.PI * i) / CIRCLE_KEYS
            const t = i / CIRCLE_KEYS
            // round what it says (from below it), or round a centre above where the part starts
            const round: Vec3 = [turn * r * Math.sin(a), 0, -r * Math.cos(a)]
            const v: Vec3 = op.round ? from : [from[0] + round[0], from[1], from[2] + r + round[2]]
            s.keys.set(keyOf(at.part, t), {
              part: at.part,
              t,
              set: {
                v,
                chain: step.chain,
                path: step.path,
                own: step.own,
                ...(op.round && { rel: { to: op.round, v: round } }),
              },
            })
          }
          break
        }
        case 'transform': {
          // a transform moves the points it finds where the rules before it set them
          const by = (h: Held<Vec3>): Held<Vec3> => ({
            ...h,
            movedBy: [...(h.movedBy ?? []), step.path],
          })
          if (op.kind === 'reverse') {
            ;[s.cat, s.thr] = [by(s.thr), by(s.cat)]
            ;[s.catchPose, s.throwPose] = [s.throwPose, s.catchPose]
            // the same ways, travelled the other way round
            s.keys = new Map(
              [...s.keys.values()].map((k) => [
                keyOf(k.part, 1 - k.t),
                {
                  ...k,
                  t: 1 - k.t,
                  set: by(k.set),
                  ...(k.frame && { frame: [k.frame[1], k.frame[0]] as [Vec3, Vec3] }),
                },
              ]),
            )
          } else if (op.kind === 'crossed') {
            // On the other side, and narrower: a hand reaching across can't
            // make its full scoop, so its catch and throw come closer together.
            const mid = (s.cat.v[0] + s.thr.v[0]) / 2
            const flipV = (v: Vec3): Vec3 => [-(mid + (v[0] - mid) * CROSSED_WIDTH), v[1], v[2]]
            const flip = (p: Held<Vec3>): Held<Vec3> => ({
              ...by(p),
              v: flipV(p.v),
              ...(p.rel && { rel: { ...p.rel, v: [-p.rel.v[0], p.rel.v[1], p.rel.v[2]] } }),
            })
            s.cat = flip(s.cat)
            s.thr = flip(s.thr)
            s.keys = new Map(
              [...s.keys].map(([k, v]) => [
                k,
                {
                  ...v,
                  set: flip(v.set),
                  ...(v.frame && { frame: [flipV(v.frame[0]), flipV(v.frame[1])] as [Vec3, Vec3] }),
                },
              ]),
            )
          } else {
            // the hands swap parts: this hand does what the other did on the
            // beat beside, on its own side, which in the mirrored frame is
            // the same numbers
            const other: Ctx = {
              ...ctx,
              hand: 1 - ctx.hand,
              slotBeat: ctx.hand === 0 ? ctx.slotBeat + 1 : ctx.slotBeat - 1,
            }
            const o = this.stateAt(other, i, framed)
            s.cat = o.cat
            s.thr = o.thr
            s.keys = new Map(o.keys)
            s.catchPose = o.catchPose
            s.throwPose = o.throwPose
            s.elbow = o.elbow
            s.peak = o.peak
            s.part = o.part
            s.off = o.off
          }
          break
        }
      }
    }
    return s
  }
}

/**
 * Where a via is once the ends of its part are where the rules leave them:
 * moved with each end by as much as it is near that end (Key).
 */
function viaAt(k: Key, s: State, nextCat: Vec3 | undefined): Vec3 {
  if (!k.frame) return k.set.v
  const [a0, b0] = k.frame
  const [a, b] = k.part === 'dwell' ? [s.cat.v, s.thr.v] : [s.thr.v, nextCat ?? b0]
  return k.set.v.map((v, i) => v + (1 - k.t) * (a[i] - a0[i]) + k.t * (b[i] - b0[i])) as Vec3
}

function resolved(
  s: State,
  hand: number,
  beat: number,
  /** The catch of the hand's next event, where its empty way ends. */
  nextCat?: Vec3,
  /** The state as the rules left it, before the engine's passes: where the vias' ends are. */
  ruled: State = s,
): Omit<ResolvedEvent, 'multiplex'> {
  const keys = [...s.keys.values()]
    .sort((a, b) => a.t - b.t)
    .map((k) => ({ ...k, set: { ...k.set, v: viaAt(k, ruled, nextCat) } }))
  const from: Record<string, RuleRef> = {
    cat: s.cat.path,
    thr: s.thr.path,
    catchPose: s.catchPose.path,
    throwPose: s.throwPose.path,
    ...(s.elbow.v && { elbow: s.elbow.path }),
    ...(s.peak.v && { catchAtPeak: s.peak.path }),
    ...(s.part.v && { part: s.part.path }),
    ...(s.dwell.v !== undefined && { dwell: s.dwell.path }),
    ...(s.off.v.length && { nodefault: s.off.path }),
  }
  for (const k of keys) from[keyOf(k.part, k.t)] = k.set.path
  const movedBy: Record<string, RuleRef[]> = {}
  for (const [key, h] of [
    ['cat', s.cat],
    ['thr', s.thr],
    ...keys.map((k) => [keyOf(k.part, k.t), k.set] as const),
  ] as const) {
    if (h.movedBy?.length) movedBy[key] = h.movedBy
  }
  const vias = (part: 'dwell' | 'empty') =>
    keys.filter((k) => k.part === part).map((k) => mirrorX(k.set.v, hand))
  const times = (part: 'dwell' | 'empty') => keys.filter((k) => k.part === part).map((k) => k.t)
  const relative: RelativePoint[] = []
  const rel = (h: Held<Vec3>, point: RelativePoint['point'], i?: number, t?: number) => {
    if (h.rel)
      relative.push({
        point,
        ...(i !== undefined && { i, t }),
        to: h.rel.to,
        v: mirrorX(h.rel.v, hand),
      })
  }
  rel(s.cat, 'cat')
  rel(s.thr, 'thr')
  for (const part of ['dwell', 'empty'] as const) {
    keys
      .filter((k) => k.part === part)
      .forEach((k, i) => rel(k.set, part === 'dwell' ? 'carryVia' : 'emptyVia', i, k.t))
  }
  return {
    beat,
    cat: mirrorX(s.cat.v, hand),
    thr: mirrorX(s.thr.v, hand),
    carryVia: vias('dwell'),
    emptyVia: vias('empty'),
    catchPose: s.catchPose.v,
    throwPose: s.throwPose.v,
    ...(s.elbow.v && { elbow: s.elbow.v }),
    ...(s.peak.v && { catchAtPeak: true }),
    ...(s.part.v && { part: s.part.v }),
    ...(s.dwell.v !== undefined && { dwell: s.dwell.v }),
    ...(Object.keys(movedBy).length && { movedBy }),
    carryT: times('dwell'),
    emptyT: times('empty'),
    ...(relative.length && { relative }),
    from,
  }
}

// ---------------------------------------------------------------------------
// Compiling.

/** The beat a preset is asked about for a hand's throw at `beat`, as sim.ts' choreoBeat. */
const slotBeatOf = (hand: number, beat: number, slot: number) => 2 * Math.floor(beat / slot) + hand

/**
 * The slot of a movement (EventChoreo) that `hand`'s event throwing at sim
 * beat `beat` of `input` is moved by: what an editor changes for a point
 * picked on that event's way.
 */
export function choreoSlotOf(
  doc: EventChoreo,
  input: SimInput,
  hand: number,
  beat: number,
): number {
  const slotBeat = slotBeatOf(hand, Math.round(beat), slotBeats(input, hand))
  return Math.floor(mod(slotBeat - hand, doc.period) / 2) % doc.events[hand].length
}

interface Pending {
  hand: number
  beat: number
  lead: SimThrow
  /** All its throws, the lead among them. */
  throws: SimThrow[]
  state: State
  multiplex: MultiplexStyle[]
  /** The engine's defaults applied to it. */
  defaults: EngineDefault[]
}

/**
 * How much of the way from where a hand threw a prop of a split multiplex
 * back to itself (a 2T beside a 3) to its usual catch it goes to catch it
 * again: a little, so the prop goes up rather than flying out sideways
 * with the hand's scoop.
 */
export const SPLIT_SELF_CATCH = 0.4

/**
 * A prop a split multiplex throws back to its own hand is caught near where
 * it left (ADR 0015, the paths no rule sets), the hand's catch pulled in to
 * it, a trick's own movement too: the other props caught with it come in
 * nearer the middle with it, which keeps them clear of the one going up.
 */
function splitSelfCatches(pending: Map<number, Pending>[], cycle: number) {
  for (const byBeat of pending) {
    for (const p of byBeat.values()) {
      if (p.throws.length < 2) continue
      for (const t of p.throws) {
        if (t.to !== t.hand || t.height <= 0 || p.multiplex[t.index] !== 'side') continue
        const target = byBeat.get((p.beat + t.height) % cycle)
        if (!target || target.state.off.v.includes('splitcatch')) continue
        const [from, to] = [p.state.thr.v, target.state.cat.v]
        const cat: Vec3 = [
          from[0] + (to[0] - from[0]) * SPLIT_SELF_CATCH,
          from[1] + (to[1] - from[1]) * SPLIT_SELF_CATCH,
          to[2],
        ]
        target.state = { ...target.state, cat: { v: cat, chain: [], path: 'default' } }
        if (!target.defaults.includes('splitcatch')) target.defaults.push('splitcatch')
      }
    }
  }
}

/** How far apart (cm) the hands are when one hands a prop to the other (a 1): about a prop's width. */
export const HAND_OFF_GAP_CM = 8

/**
 * A 1 thrown with the arms crossed (a 531 Mills Mess) is a hand-off: the
 * catching hand reaches to the throwing one and takes the prop a prop's
 * width from where it leaves, instead of the prop flying across the arms
 * (ADR 0015, the paths no rule sets). Any other 1 flies to the other
 * hand's catch, as the owner asked: a hand-off elsewhere is the handover
 * move's. Not a 1 thrown down, palm to the floor (a slam): that one drops
 * to the other hand's catch. The catching hand has the time to: what
 * lands as a 1 shortens its dwell. The throwing hand keeps its point, so
 * it is not rushed back at a long dwell. Only where a library style or the
 * default put the catch: a trick's own movement keeps its points.
 */
function handOffs(pending: Map<number, Pending>[], cycle: number, unit: number) {
  for (const byBeat of pending) {
    for (const p of byBeat.values()) {
      const t = p.lead
      if (t.height !== unit || t.to === t.hand) continue
      // a 1 thrown down, palm to the floor (a slam), goes down to the other
      // hand's catch: the hand doesn't come up for it
      if (p.state.throwPose.v === 'claw') continue
      const target = pending[t.to].get((p.beat + t.height) % cycle)
      if (!target || target.state.cat.own || target.state.off.v.includes('handoff')) continue
      // crossed: the throw or the catch on the other side of the middle (x
      // is measured outward for the hand)
      if (p.state.thr.v[0] >= 0 && target.state.cat.v[0] >= 0) continue
      const from = mirrorX(p.state.thr.v, p.hand)
      const to = mirrorX(target.state.cat.v, t.to)
      const d: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
      const len = Math.hypot(...d)
      const dir: Vec3 = len > 1e-6 ? [d[0] / len, d[1] / len, d[2] / len] : [outward(t.to), 0, 0]
      const g = Math.min(HAND_OFF_GAP_CM, len)
      const cat: Vec3 = [from[0] + g * dir[0], from[1] + g * dir[1], from[2] + g * dir[2]]
      target.state = { ...target.state, cat: { v: mirrorX(cat, t.to), chain: [], path: 'default' } }
      target.defaults.push('handoff')
    }
  }
}

/**
 * The doc's rules resolved for every event of `input`: what buildSim
 * animates. Entries the rules refer to come from the doc's defs first, then
 * the library.
 */
export function compileChoreo(doc: ChoreoDoc, input: SimInput, library: Library): AnimationSpec {
  if (input.entry?.length) {
    const { entry, ...pattern } = input
    const spec = compileChoreo(doc, pattern, library)
    // The entry as a pattern of its own, moved on by whole cycles so its
    // beats keep their place in the presets' count.
    const first = Math.min(...entry.map((t) => t.beat))
    const by = spec.cycle * Math.ceil(-first / spec.cycle)
    const throws = entry.map((t) => ({ ...t, beat: t.beat + by }))
    const own = compileChoreo(doc, { ...pattern, period: by, fullPeriod: by, throws }, library)
    const events = own.events.map((es) =>
      es.filter((e) => e.beat < by).map((e) => ({ ...e, beat: e.beat - by })),
    ) as [ResolvedEvent[], ResolvedEvent[]]
    return { ...spec, entry: events }
  }
  const problems: string[] = []
  const steps = flatten(doc, library, problems)
  const { period, eventCycle } = periodsOf(steps, input.fullPeriod)
  const unit = input.unit ?? 1
  const slots = [slotBeats(input, 0), slotBeats(input, 1)]
  const cycle = [...slots.map((s) => (period / 2) * s), eventCycle].reduce(lcm, input.fullPeriod)
  const r = new Resolver(steps, library, problems)

  // the throws landing in each hand, by the beat of the cycle they land on
  const landing: Map<number, { height: number; crossing: boolean; tossed: boolean }[]>[] = [
    new Map(),
    new Map(),
  ]
  for (let k = 0; k * input.fullPeriod < cycle; k++) {
    for (const t of input.throws) {
      if (t.height <= 0) continue
      const at = mod(t.beat + k * input.fullPeriod + t.height, cycle)
      const list = landing[t.to].get(at) ?? []
      list.push({ height: t.height / unit, crossing: t.to !== t.hand, tossed: t.tossed ?? false })
      landing[t.to].set(at, list)
    }
  }
  // each hand's events with their lead throw and state, by beat
  const pending: Map<number, Pending>[] = [new Map(), new Map()]
  for (let hand = 0; hand < 2; hand++) {
    const byBeat = new Map<number, SimThrow[]>()
    for (let k = 0; k * input.fullPeriod < cycle; k++) {
      for (const t of input.throws) {
        if (t.hand !== hand) continue
        const beat = t.beat + k * input.fullPeriod
        byBeat.set(beat, [...(byBeat.get(beat) ?? []), { ...t, beat }])
      }
    }
    const evs = [...byBeat]
      .sort((a, b) => a[0] - b[0])
      .map(([beat, throws]) => {
        const slotBeat = slotBeatOf(hand, beat, slots[hand])
        const ctxOf = (t: SimThrow): Ctx => ({
          hand,
          beat,
          slotBeat,
          height: t.height / unit,
          crossing: t.to !== t.hand,
          tossed: t.tossed ?? false,
          index: t.index,
          prop: t.prop,
          caught: landing[hand].get(beat) ?? [],
          throws: throws.length,
        })
        // the throw that stands for the event: the highest, the one on top
        const lead = throws.reduce((a, b) => (b.height > a.height ? b : a), throws[0])
        return { beat, throws, lead, ctxOf, ctx: ctxOf(lead) }
      })
    // each event's empty way ends at the next one's catch, the last's at the first's
    evs.forEach((e, i) => (e.ctx.next = evs[(i + 1) % evs.length].ctx))
    for (const { beat, throws, lead, ctxOf, ctx } of evs) {
      const multiplex: MultiplexStyle[] = []
      for (const t of throws) {
        multiplex[t.index] = r.stateAt(
          t === lead ? ctx : { ...ctxOf(t), next: ctx.next },
        ).multiplex.v
      }
      pending[hand].set(beat, {
        hand,
        beat,
        lead,
        throws,
        state: r.stateAt(ctx),
        multiplex,
        defaults: [],
      })
    }
  }
  // the vias follow the ends as the rules leave them, not the engine's
  // passes below, which keep the ways they had
  const ruled = new Map(pending.flatMap((m) => [...m.values()].map((p) => [p, p.state] as const)))
  handOffs(pending, cycle, unit)
  splitSelfCatches(pending, cycle)
  const events: [ResolvedEvent[], ResolvedEvent[]] = [[], []]
  for (let hand = 0; hand < 2; hand++) {
    const ps = [...pending[hand].values()].sort((a, b) => a.beat - b.beat)
    for (const [i, p] of ps.entries()) {
      const next = ps[(i + 1) % ps.length]
      events[hand].push({
        ...resolved(p.state, hand, p.beat, ruled.get(next)!.cat.v, ruled.get(p)),
        multiplex: p.multiplex,
        ...(p.defaults.length && { defaults: p.defaults }),
      })
    }
  }
  return { period, cycle, eventCycle, events, problems: [...new Set(problems)] }
}

/**
 * A doc's movement where no pattern is at hand: each hand's slots over the
 * doc's period, as the presets write them, for the editor to show and move.
 * Rules that select by a throw (height, crossing, index, prop, caught, event) apply
 * only once there is a pattern, so they are left out here.
 */
export function movementOfDoc(doc: ChoreoDoc, library: Library): EventChoreo {
  const problems: string[] = []
  const steps = flatten(doc, library, problems).filter(({ chain }) =>
    chain.every(
      (s) =>
        s.height === undefined &&
        s.crossing === undefined &&
        s.tossed === undefined &&
        s.index === undefined &&
        s.prop === undefined &&
        !s.caught &&
        s.multiplex === undefined &&
        !s.event,
    ),
  )
  const { period } = periodsOf(steps, 1)
  const r = new Resolver(steps, library, problems)
  const events = [0, 1].map((hand) => {
    const ctxs = Array.from({ length: period / 2 }, (_, slot): Ctx => {
      const slotBeat = hand + 2 * slot
      return { hand, beat: slotBeat, slotBeat }
    })
    ctxs.forEach((c, i) => (c.next = ctxs[(i + 1) % ctxs.length]))
    return ctxs.map((ctx): ChoreoEvent => {
      const e = resolved(r.stateAt(ctx), hand, ctx.slotBeat, r.stateAt(ctx.next!).cat.v)
      return {
        thr: e.thr,
        cat: e.cat,
        carryVia: e.carryVia,
        emptyVia: e.emptyVia,
        ...ownTimes('carryT', e.cat, e.carryVia, e.thr, e.carryT),
        ...ownTimes(
          'emptyT',
          e.thr,
          e.emptyVia,
          mirrorX(r.stateAt(ctx.next!).cat.v, hand),
          e.emptyT,
        ),
        ...(e.catchPose !== 'normal' && { catchPose: e.catchPose }),
        ...(e.throwPose !== 'normal' && { throwPose: e.throwPose }),
      }
    })
  })
  return { period, events }
}

// ---------------------------------------------------------------------------
// From today's forms.

/**
 * A movement written slot by slot (EventChoreo: a preset sampled, a trick's
 * own, Juggling Lab's) as rules per beat of the presets' count.
 */
export function rulesFromEvents(doc: EventChoreo): Rule[] {
  const rules: Rule[] = []
  doc.events.forEach((slots, hand) =>
    slots.forEach((e, slot) => {
      const select: Selector = {
        hand: hand as 0 | 1,
        beat: { period: doc.period, i: hand + 2 * slot },
      }
      const m = (p: Vec3) => mirrorX(p, hand)
      const times = slotTimes(slots, slot)
      const vias = (part: 'dwell' | 'empty', pts: Vec3[], ts: number[] = []) =>
        pts.map((p, i): Rule => ({
          select,
          at: `${part}@${anchorT(ts[i])}`,
          ops: [{ op: 'via', v: m(p) }],
        }))
      rules.push(
        {
          select,
          at: 'catch',
          ops: [{ op: 'place', v: m(e.cat) }, ...(e.catchPose ? [pose(e.catchPose)] : [])],
        },
        {
          select,
          at: 'throw',
          ops: [{ op: 'place', v: m(e.thr) }, ...(e.throwPose ? [pose(e.throwPose)] : [])],
        },
        ...vias('dwell', e.carryVia, times.carryT),
        ...vias('empty', e.emptyVia, times.emptyT),
      )
    }),
  )
  return rules
}

const pose = (p: HandStyle): Op => ({ op: 'pose', pose: p })

/** A way's times, where they are not the ones its points' spacing gives (viaTimes). */
function ownTimes<K extends 'carryT' | 'emptyT'>(
  key: K,
  from: Vec3,
  vias: Vec3[],
  to: Vec3,
  times: number[] | undefined,
): Partial<Record<K, number[]>> {
  if (!vias.length || !timesFit(times, vias.length)) return {}
  const spaced = viaTimes(from, vias, to)
  return times.every((t, i) => Math.abs(t - spaced[i]) < 1e-5)
    ? {}
    : ({ [key]: times } as Record<K, number[]>)
}

/** A via's time as its anchor writes it: to six places, which keeps a stored movement's JSON short. */
const anchorT = (t: number) => Math.round(t * 1e6) / 1e6

/** The id a doc's own movement goes under in its defs. */
export const OWN_MOVEMENT = 'movement'

/**
 * Today's settings as a doc: a movement of the trick's own (or one picked
 * by id from the library), modifiers by id directly after it, then the
 * trick's styles for every throw, then per throw (`throwKey`, which needs
 * the pattern's full period), then the trick's own rules. What each said,
 * the rules say, in the order that keeps who wins: the styles win over the
 * movement's poses and the modifiers', a throw's own over the trick's, and
 * the trick's rules over all of them.
 */
export function docFromSettings(
  s: {
    /** A library entry for the movement, when there is no own one. */
    style?: string
    movement?: EventChoreo | ChoreoFn
    /** The period of a ChoreoFn `movement`. */
    movementPeriod?: number
    modifiers?: readonly string[]
    styles?: ThrowStyles
    /** A trick's own rules, last: they refine all the rest for the events they select. */
    rules?: readonly Rule[]
  },
  fullPeriod: number,
): ChoreoDoc {
  const rules: Rule[] = []
  const defs: Record<string, Rule[]> = {}
  if (s.movement) {
    const events =
      typeof s.movement === 'function'
        ? eventsFromChoreo(s.movement, s.movementPeriod ?? 2)
        : s.movement
    defs[OWN_MOVEMENT] = rulesFromEvents(events)
    rules.push({ select: {}, mods: [{ id: OWN_MOVEMENT }] })
  } else if (s.style) {
    rules.push({ select: {}, mods: [{ id: s.style }] })
  }
  for (const id of s.modifiers ?? []) rules.push({ select: {}, mods: [{ id }] })
  const st = s.styles ?? {}
  const styleRules = (
    select: Selector,
    x: Partial<{ multiplex: MultiplexStyle; throw: HandStyle; catch: HandStyle }>,
  ) => {
    if (x.multiplex) rules.push({ select, ops: [{ op: 'multiplex', style: x.multiplex }] })
    if (x.throw) rules.push({ select, at: 'throw', ops: [pose(x.throw)] })
    if (x.catch) rules.push({ select, at: 'catch', ops: [pose(x.catch)] })
  }
  styleRules({}, st)
  for (const [key, x] of Object.entries(st.overrides ?? {})) {
    const m = /^(\d+)\.(\d+)$/.exec(key)
    if (!m) continue
    styleRules({ event: { cycle: fullPeriod, i: Number(m[1]) }, index: Number(m[2]) }, x)
  }
  rules.push(...(s.rules ?? []))
  return { version: 1, rules, ...(Object.keys(defs).length > 0 && { defs }) }
}

/** buildSim's spec for a ChoreoFn and today's styles: the shortest way from the old call. */
export function specFromChoreo(
  input: SimInput,
  choreo: ChoreoFn,
  choreoPeriod: number,
  styles?: ThrowStyles,
): AnimationSpec {
  const doc = docFromSettings(
    { movement: choreo, movementPeriod: choreoPeriod, styles },
    input.fullPeriod,
  )
  return compileChoreo(doc, input, {})
}
