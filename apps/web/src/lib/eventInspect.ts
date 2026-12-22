import type {
  AnimationSpec,
  ChoreoDoc,
  EngineDefault,
  ResolvedEvent,
  Rule,
  RuleRef,
  Selector,
  Sim,
  SimInput,
  SimThrow,
} from '@gojuggle/animator-core'
import { OWN_MOVEMENT } from '@gojuggle/animator-core'
import { MODIFIERS, MOVES, PRESETS } from '@gojuggle/animator-presets'
import type { TimelineEvent } from './eventTimeline'

// What the event inspector shows of an event picked on the timeline: the
// throws it makes and catches, each value the spec resolved for it and
// which rule set it (the spec's provenance, `from`), and the selectors a
// new rule could pick it with.

/** One value of the event and what set it. */
export interface InspectedValue {
  /** What it is: Catch, Throw, Carry point 1, ... */
  label: string
  /** The value in words: a point in cm, a pose. */
  value: string
  /** What set it, in words: a trick rule, a modifier, the preset, the engine's default. */
  from: string
  /** Whether a rule of the trick's own set it, rather than the style, a modifier or a default. */
  own: boolean
}

export interface InspectedEvent {
  hand: number
  /** The event's beat in the spec's cycle (sim beats). */
  beat: number
  /** What it throws and what it catches, as siteswap writes them. */
  makes: string
  catches: string
  values: InspectedValue[]
  /** The engine's defaults that changed it, each with the rule that leaves it out for this event. */
  defaults: { id: EngineDefault; label: string; note: string; off: Rule }[]
  /** Ways to pick this event in a new rule, narrowest first. */
  scopes: { value: 'event' | 'hand' | 'all'; label: string; select: Selector }[]
}

const mod = (a: number, n: number) => ((a % n) + n) % n
const HANDS = ['Right', 'Left']

const label = (t: SimThrow, unit: number, sync: boolean) =>
  `${Math.round((t.height / unit) * 100) / 100}${sync && t.to !== t.hand ? 'x' : ''}${t.tossed ? 'T' : ''}`
const several = (ts: string[]) => (ts.length > 1 ? `[${ts.join('')}]` : (ts[0] ?? 'nothing'))

const ENTRY_LABELS: Record<string, string> = {
  ...Object.fromEntries(Object.entries(PRESETS).map(([k, p]) => [k, `the ${p.label} preset`])),
  reversecascade: 'the Reverse preset',
  ...Object.fromEntries(Object.entries(MODIFIERS).map(([k, m]) => [k, `the ${m.label} modifier`])),
  ...Object.fromEntries(Object.entries(MOVES).map(([k, m]) => [k, `the ${m.label} move`])),
  [OWN_MOVEMENT]: "the trick's own movement",
}

/**
 * A provenance path in words: the doc's rule it starts at, which is the
 * style, a modifier, a throw style, or a rule of the trick's own (the last
 * `trickRules` of the doc's rules, as docOf puts them).
 */
export function describeRef(ref: RuleRef | undefined, doc: ChoreoDoc, trickRules: number): string {
  if (ref === undefined || ref === 'default') return 'the engine’s default'
  const i = ref[0]
  const rule = doc.rules[i]
  if (!rule) return 'a rule'
  const first = doc.rules.length - trickRules
  const what = (r: Rule) =>
    r.mods?.length
      ? r.mods.map((m) => ENTRY_LABELS[m.id] ?? m.id).join(', ')
      : (r.ops ?? []).map((o) => o.op).join(', ')
  return i >= first ? `trick rule ${i - first + 1} (${what(rule)})` : what(rule)
}

/** The engine's defaults in words, for the inspector. */
export const ENGINE_DEFAULT_LABELS: Record<EngineDefault, { label: string; note: string }> = {
  handoff: {
    label: 'Hand-off',
    note: 'A 1 thrown with the arms crossed: this hand reaches to the other and takes the prop from it.',
  },
  splitcatch: {
    label: 'Split catch',
    note: 'A prop of a split multiplex thrown back to this hand: caught near where it left, so it goes up rather than out.',
  },
}

const cm = (v: readonly number[]) => v.map((x) => Math.round(x)).join(', ')

/** The spec's event for a timeline event, and what the inspector shows of it. */
/** How long a hand holds before its throw at sim beat `at` (the hold may cross the loop's start). */
function heldFor(sim: Sim, hand: number, at: number): number {
  const seg = sim.handSegs[hand]?.find(
    (g) => g.kind === 'carry' && (g.props?.length ?? 0) > 0 && Math.abs(g.t1 - at) < 1e-6,
  )
  return seg ? seg.t1 - seg.t0 : 0
}

export function inspectEvent(
  e: TimelineEvent,
  {
    sim,
    input,
    spec,
    doc,
    trickRules,
  }: {
    sim: Sim
    input: SimInput
    spec: AnimationSpec
    doc: ChoreoDoc
    trickRules: number
  },
  /**
   * The beats "this event only" counts in: the spec's cycle by default, or
   * a folded timeline's, where the event is every one of its repetitions.
   */
  eventCycle = spec.cycle,
): InspectedEvent | null {
  if (e.at === null) return null
  const hand = e.lane
  const simBeat = Math.round(sim.loop.start + e.at)
  const beat = mod(simBeat, spec.cycle)
  const resolved: ResolvedEvent | undefined = spec.events[hand].find((r) => r.beat === beat)
  if (!resolved) return null
  const unit = sim.unit ?? 1
  const sync = input.throws.some((a) =>
    input.throws.some((b) => a.beat === b.beat && a.hand !== b.hand),
  )
  const made = input.throws
    .filter((t) => t.hand === hand && t.beat === mod(simBeat, input.fullPeriod))
    .sort((a, b) => b.height - a.height)
  const caught = input.throws
    .filter(
      (t) =>
        t.to === hand &&
        t.height > 0 &&
        mod(t.beat + t.height, input.fullPeriod) === mod(simBeat, input.fullPeriod),
    )
    .sort((a, b) => b.height - a.height)
  const firstOwn = doc.rules.length - trickRules
  const isOwn = (ref: RuleRef | undefined) => Array.isArray(ref) && ref[0] >= firstOwn
  const from = (key: string) => {
    const ref = resolved.from[key]
    const moved = resolved.movedBy?.[key] ?? []
    const words = [describeRef(ref, doc, trickRules)]
    if (moved.length)
      words.push(`moved by ${moved.map((m) => describeRef(m, doc, trickRules)).join(', ')}`)
    return { from: words.join(', '), own: isOwn(ref) || moved.some(isOwn) }
  }
  const values: InspectedValue[] = [
    { label: 'Catch', value: `${cm(resolved.cat)} cm`, ...from('cat') },
    ...resolved.carryVia.map((p, i) => ({
      label: `Carry point ${i + 1}`,
      value: `${cm(p)} cm`,
      ...from(`dwell@${resolved.carryT?.[i] ?? ''}`),
    })),
    { label: 'Throw', value: `${cm(resolved.thr)} cm`, ...from('thr') },
    ...resolved.emptyVia.map((p, i) => ({
      label: `Empty point ${i + 1}`,
      value: `${cm(p)} cm`,
      ...from(`empty@${resolved.emptyT?.[i] ?? ''}`),
    })),
    {
      // as the animation has it: a rule's dwell can be held short of what it asks
      label: 'Dwell',
      value: `${Math.round((heldFor(sim, hand, sim.loop.start + e.at) / unit) * 100) / 100} beats`,
      ...(resolved.dwell === undefined
        ? { from: "the animation's dwell", own: false }
        : from('dwell')),
    },
    { label: 'Catch pose', value: resolved.catchPose, ...from('catchPose') },
    { label: 'Throw pose', value: resolved.throwPose, ...from('throwPose') },
  ]
  if (resolved.elbow) values.push({ label: 'Elbow', value: resolved.elbow, ...from('elbow') })
  if (resolved.catchAtPeak)
    values.push({ label: 'Catch at the peak', value: 'yes', ...from('catchAtPeak') })
  if (resolved.from.nodefault)
    values.push({ label: 'Engine default left out', value: 'yes', ...from('nodefault') })
  if (resolved.part)
    values.push({ label: 'Passes others', value: `in ${resolved.part}`, ...from('part') })
  if (resolved.relative?.length)
    values.push({
      label: 'Measured from',
      value: resolved.relative.map((r) => `${r.point} from ${r.to}`).join(', '),
      from: 'a rule',
      own: false,
    })
  const lead = made[0]
  const such: Selector = lead
    ? {
        height: Math.round((lead.height / unit) * 100) / 100,
        crossing: lead.to !== lead.hand,
        ...(lead.tossed && { tossed: true }),
      }
    : {}
  const throwWords = lead ? label(lead, unit, true) : 'throw'
  const thisEvent: Selector = {
    hand: hand as 0 | 1,
    event: { cycle: eventCycle, i: mod(simBeat, eventCycle) },
  }
  const defaults = (resolved.defaults ?? []).map((id) => ({
    id,
    ...ENGINE_DEFAULT_LABELS[id],
    off: { select: thisEvent, ops: [{ op: 'nodefault' as const, default: id }] },
  }))
  return {
    hand,
    beat,
    makes: several(made.map((t) => label(t, unit, sync))),
    catches: several(caught.map((t) => label(t, unit, sync))),
    values,
    defaults,
    scopes: [
      { value: 'event', label: 'This event only', select: thisEvent },
      {
        value: 'hand',
        label: `Every ${throwWords} of the ${HANDS[hand].toLowerCase()} hand`,
        select: { hand: hand as 0 | 1, ...such },
      },
      { value: 'all', label: `Every ${throwWords}`, select: such },
    ],
  }
}

/**
 * The timeline's events a rule of the trick's own touches (its index among
 * the trick's rules): those where it set a value, or moved one another rule
 * set. Ids of `events`, so the timeline can light them.
 */
export function eventsTouchedBy(
  rule: number,
  events: readonly TimelineEvent[],
  {
    sim,
    spec,
    doc,
    trickRules,
  }: { sim: Sim; spec: AnimationSpec; doc: ChoreoDoc; trickRules: number },
): Set<string> {
  const index = doc.rules.length - trickRules + rule
  const byRule = (ref: RuleRef | undefined) => Array.isArray(ref) && ref[0] === index
  const touched = new Set<string>()
  for (const e of events) {
    if (e.at === null) continue
    const beat = mod(Math.round(sim.loop.start + e.at), spec.cycle)
    const r = spec.events[e.lane]?.find((x) => x.beat === beat)
    if (!r) continue
    const hit =
      Object.values(r.from).some(byRule) ||
      Object.values(r.movedBy ?? {}).some((refs) => refs.some(byRule))
    if (hit) {
      touched.add(e.id)
      // a hold across the loop's start is drawn in two pieces
      touched.add(`${e.id}~`)
    }
  }
  return touched
}

/**
 * One event of a pattern, as a review remark is anchored to it: the hand and
 * the event's beat in a cycle of the spec, as the `event` selector writes it
 * (ADR 0015's one address for a moment), so it still finds the event when
 * the animation's cycle changes.
 */
export interface EventAddress {
  hand: 0 | 1
  cycle: number
  i: number
}

/** The address of a timeline event, or null for a piece without its throw. */
export function addressOf(
  e: TimelineEvent,
  { sim, spec }: { sim: Sim; spec: AnimationSpec },
): EventAddress | null {
  if (e.at === null) return null
  return {
    hand: e.lane as 0 | 1,
    cycle: spec.cycle,
    i: mod(Math.round(sim.loop.start + e.at), spec.cycle),
  }
}

/** Whether a timeline event is at an address: its hand, and its beat in the address's cycle. */
export function isAt(
  e: TimelineEvent,
  at: EventAddress,
  ctx: { sim: Sim; spec: AnimationSpec },
): boolean {
  if (e.at === null || e.lane !== at.hand) return false
  return mod(Math.round(ctx.sim.loop.start + e.at), at.cycle) === mod(at.i, at.cycle)
}
