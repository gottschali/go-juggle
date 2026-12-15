import type { ChoreoEvent, EventChoreo, Vec3 } from '@gojuggle/animator-core'

// Juggling Lab's JML patterns -> EventChoreo.
//
// A JML pattern written event by event (`<line notation="jml">` in Juggling
// Lab's pattern lists) moves its hands through the positions of its events,
// at their times: richer than a `hands=` table (jlChoreo.ts), which is all
// the siteswap lines and a JML pattern's <basepattern> have. This module
// reads one, applies its symmetries to get both hands over a whole loop, and
// fits the events onto the beats of its base siteswap, so the movement plays
// on our animator as a choreography. Only type imports, so a plain node
// script can run it.
//
// ## JML in brief (Juggling Lab's jml/ package)
//
// An <event> is a hand at (x, y, z) cm and time t seconds, x lateral (the
// right hand's side positive), y front/back, z up from the hand's rest
// height. Its transitions say what the hand does there: throw, catch
// (softcatch, grabcatch) or holding a path; an event with none is a point
// the hand passes. The listed events are the primary ones; the symmetries
// make the rest. `delay` repeats everything `delay` seconds later with the
// paths permuted by its pperm (one loop). `switchdelay` (jperm `(1,1*)`)
// repeats every event half a loop later in the other hand, x mirrored, paths
// permuted by its pperm. Paths only matter here for following a prop from
// its throw to its catch.
//
// ## Beats
//
// Our choreography has one event per hand per beat of that hand: buildSim
// asks for hand h's n-th slot at beat 2n + h, its throw position, the catch
// before it, and the points between. A JML pattern has no beats, so they
// come from the base siteswap: a loop holds a whole number of its periods
// (usually one, or two for an odd asynchronous period, but the Yo-Yo's holds
// two of (4,2), and a Library of Juggling GIF of a 3 six), so N beats, a
// beat every loop/N seconds. How many periods (up to MAX_PERIODS),
// and the time t0 of the first beat, are fitted so the throw events land on
// the beats whose throws they are, with flights as long as those throws'
// heights. A beat whose throw has no event (a held 2, a 0) takes the hand's
// position at its time.
//
// ## Hands
//
// Our hand 0 makes the first throw of the siteswap. Asynchronous, Juggling
// Lab's right hand does too, so it is hand 0, positions unchanged.
// Synchronous, Juggling Lab gives a pair (a,b)'s a to the left hand, so the
// whole pattern is mirrored: the left hand is hand 0, x negated. A pattern
// edited away from that (the Yo-Yo's right hand throws (4,2)'s 4) is fitted
// the other way round, so either JML hand can be hand 0.

export type JmlHand = 'left' | 'right'
export type JmlTransitionType = 'throw' | 'catch' | 'softcatch' | 'grabcatch' | 'holding'

export interface JmlTransition {
  type: JmlTransitionType
  path: number
}

export interface JmlEvent {
  x: number
  y: number
  z: number
  t: number
  juggler: number
  hand: JmlHand
  transitions: JmlTransition[]
}

export interface JmlSymmetry {
  type: 'delay' | 'switch' | 'switchdelay'
  jperm?: string
  pperm: string
  delay?: number
}

export interface JmlPattern {
  title?: string
  /** The <basepattern>'s parameters (pattern=...;hands=...), when it has one. */
  base?: Record<string, string>
  jugglers: number
  paths: number
  symmetries: JmlSymmetry[]
  events: JmlEvent[]
}

export class JmlError extends Error {}

const unescapeXml = (s: string) =>
  s
    .replaceAll('&apos;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')

const attrsOf = (tag: string): Record<string, string> =>
  Object.fromEntries(
    [...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], unescapeXml(m[2])]),
  )

const num = (attrs: Record<string, string>, key: string, fallback?: number): number => {
  const v = attrs[key] === undefined ? fallback : parseFloat(attrs[key])
  if (v === undefined || Number.isNaN(v)) throw new JmlError(`bad or missing ${key}`)
  return v
}

/** Parses one JML <pattern> (the first in the text). */
export function parseJml(xml: string): JmlPattern {
  const body = xml.match(/<pattern>([\s\S]*?)<\/pattern>/)?.[1]
  if (body === undefined) throw new JmlError('no <pattern>')
  const title = body.match(/<title>([\s\S]*?)<\/title>/)?.[1]
  const baseText = body.match(/<basepattern[^>]*>([\s\S]*?)<\/basepattern>/)?.[1]
  const base = baseText
    ? Object.fromEntries(
        unescapeXml(baseText)
          .split(';')
          .map((part) => part.split('='))
          .filter((kv) => kv.length >= 2)
          .map(([k, ...v]) => [k.trim(), v.join('=').trim()]),
      )
    : undefined
  const setup = attrsOf(body.match(/<setup[^>]*>/)?.[0] ?? '')
  const symmetries = [...body.matchAll(/<symmetry[^>]*>/g)].map((m): JmlSymmetry => {
    const a = attrsOf(m[0])
    if (a.type !== 'delay' && a.type !== 'switch' && a.type !== 'switchdelay') {
      throw new JmlError(`unknown symmetry ${a.type}`)
    }
    return {
      type: a.type,
      pperm: a.pperm ?? '',
      ...(a.jperm !== undefined && { jperm: a.jperm }),
      ...(a.delay !== undefined && { delay: num(a, 'delay') }),
    }
  })
  const events = [...body.matchAll(/<event([^>]*?)(\/>|>([\s\S]*?)<\/event>)/g)].map(
    (m): JmlEvent => {
      const a = attrsOf(m[1])
      const [jug, hand] = (a.hand ?? '').split(':')
      if (hand !== 'left' && hand !== 'right') throw new JmlError(`bad hand ${a.hand}`)
      const transitions = [...(m[3] ?? '').matchAll(/<(\w+)([^>]*)\/>/g)].map(
        (tm): JmlTransition => {
          const type = tm[1] as JmlTransitionType
          if (!['throw', 'catch', 'softcatch', 'grabcatch', 'holding'].includes(type)) {
            throw new JmlError(`unknown transition ${type}`)
          }
          return { type, path: num(attrsOf(tm[2]), 'path') }
        },
      )
      return {
        x: num(a, 'x', 0),
        y: num(a, 'y', 0),
        z: num(a, 'z', 0),
        t: num(a, 't'),
        juggler: parseInt(jug, 10),
        hand,
        transitions,
      }
    },
  )
  return {
    ...(title !== undefined && { title: unescapeXml(title).trim() }),
    ...(base && { base }),
    jugglers: num(setup, 'jugglers', 1),
    paths: num(setup, 'paths'),
    symmetries,
    events,
  }
}

// ── permutations of paths, 1-based, as Juggling Lab writes them: (1,2)(3) ──

/** A path permutation as a map: perm[p] is where path p goes. */
const parsePerm = (s: string, size: number): number[] => {
  const perm = Array.from({ length: size + 1 }, (_, i) => i)
  for (const cycle of s.matchAll(/\(([^)]*)\)/g)) {
    const elems = cycle[1].split(',').map((e) => parseInt(e.trim(), 10))
    if (elems.some((e) => Number.isNaN(e) || e < 1 || e > size)) {
      throw new JmlError(`bad permutation ${s}`)
    }
    elems.forEach((e, i) => (perm[e] = elems[(i + 1) % elems.length]))
  }
  return perm
}
const invert = (perm: number[]): number[] => {
  const inv = [...perm]
  perm.forEach((to, from) => (inv[to] = from))
  return inv
}
const power = (perm: number[], n: number, p: number): number => {
  const f = n < 0 ? invert(perm) : perm
  for (let i = 0; i < Math.abs(n); i++) p = f[p]
  return p
}

export interface JmlTimeline {
  /** Seconds the pattern takes to repeat: the delay symmetry's delay. */
  loop: number
  /** Every event from loop `-1` to loop `loops`, symmetries applied, by time. */
  events: JmlEvent[]
}

/** The pattern's events over several loops, its symmetries applied. */
export function jmlTimeline(p: JmlPattern, loops = 3): JmlTimeline {
  if (p.jugglers !== 1) throw new JmlError('only one juggler')
  const delay = p.symmetries.filter((s) => s.type === 'delay')
  if (delay.length !== 1 || !delay[0].delay) throw new JmlError('needs one delay symmetry')
  const loop = delay[0].delay
  const loopPerm = parsePerm(delay[0].pperm, p.paths)
  const switches = p.symmetries.filter((s) => s.type !== 'delay')
  if (switches.length > 1) throw new JmlError('more than one switch symmetry')
  const sw = switches[0]
  if (sw && sw.jperm !== '(1,1*)') throw new JmlError(`unsupported jperm ${sw.jperm}`)
  const swPerm = sw ? parsePerm(sw.pperm, p.paths) : null
  const images: { k: number; dt: number }[] = !sw
    ? [{ k: 0, dt: 0 }]
    : [
        { k: 0, dt: 0 },
        { k: 1, dt: sw.type === 'switchdelay' ? loop / 2 : 0 },
      ]
  const out: JmlEvent[] = []
  for (let m = -1; m <= loops; m++) {
    for (const e of p.events) {
      for (const { k, dt } of images) {
        const mapPath = (path: number) =>
          power(loopPerm, m, k === 1 && swPerm ? swPerm[path] : path)
        out.push({
          ...e,
          x: k === 1 ? -e.x : e.x,
          t: e.t + dt + m * loop,
          hand: k === 1 ? (e.hand === 'left' ? 'right' : 'left') : e.hand,
          transitions: e.transitions.map((tr) => ({ ...tr, path: mapPath(tr.path) })),
        })
      }
    }
  }
  out.sort((a, b) => a.t - b.t)
  return { loop, events: out }
}

// ── the base siteswap's beats ──

export type SlotKind = 'throw' | 'hold' | 'empty'

export interface SiteswapSlots {
  sync: boolean
  /** Beats of a period, both hands: the pattern's, doubled when an odd period swaps hands. */
  beats: number
  /** Per engine hand, its beats in order: what it does there and its highest throw. */
  slots: { kind: SlotKind; height: number }[][]
}

interface Throw {
  value: number
  cross: boolean
  tossed: boolean
}

const VALUE = /[0-9a-wyz]/

/**
 * The slots of a solo siteswap in Juggling Lab's notation, enough of it for
 * the patterns its pattern lists write: single throws and multiplexes, with
 * x and modifier letters, asynchronous or synchronous pairs with `*`.
 */
export function siteswapSlots(pattern: string): SiteswapSlots {
  const s = pattern.replace(/\s/g, '')
  let i = 0
  const readThrow = (): Throw => {
    const ch = s[i]
    if (!ch || !VALUE.test(ch)) throw new JmlError(`bad throw at ${i} in ${pattern}`)
    i++
    const value = /\d/.test(ch) ? Number(ch) : ch.charCodeAt(0) - 87
    let cross = false
    let tossed = false
    while (i < s.length && /[xpA-Z]/.test(s[i])) {
      if (s[i] === 'x') cross = true
      if (s[i] === 'T') tossed = true
      i++
    }
    return { value, cross, tossed }
  }
  const readBeat = (): Throw[] => {
    if (s[i] !== '[') return [readThrow()]
    i++
    const ts: Throw[] = []
    while (s[i] !== ']') {
      if (i >= s.length) throw new JmlError(`unclosed [ in ${pattern}`)
      ts.push(readThrow())
    }
    i++
    return ts
  }
  const sync = s.startsWith('(')
  // per beat: the throws of each engine hand at it (async: one hand)
  const beats: Throw[][][] = []
  if (sync) {
    const pairs: [Throw[], Throw[]][] = []
    while (i < s.length) {
      if (s[i] === '*') {
        i++
        pairs.push(...pairs.map(([a, b]): [Throw[], Throw[]] => [b, a]))
        continue
      }
      if (s[i] !== '(') throw new JmlError(`bad character ${s[i]} in ${pattern}`)
      i++
      const a = readBeat()
      if (s[i] !== ',') throw new JmlError(`want , at ${i} in ${pattern}`)
      i++
      const b = readBeat()
      if (s[i] !== ')') throw new JmlError(`want ) at ${i} in ${pattern}`)
      i++
      pairs.push([a, b])
    }
    for (const [a, b] of pairs) beats.push([a, b], [[], []])
  } else {
    const seq: Throw[][] = []
    while (i < s.length) seq.push(readBeat())
    const twice = seq.length % 2 === 1 ? [...seq, ...seq] : seq
    twice.forEach((ts, b) => beats.push(b % 2 === 0 ? [ts, []] : [[], ts]))
  }
  if (beats.length === 0) throw new JmlError('empty siteswap')
  const slots: SiteswapSlots['slots'] = [[], []]
  beats.forEach((hands, b) => {
    for (const h of [0, 1]) {
      if (sync ? b % 2 === 1 : b % 2 !== h) continue
      const ts = hands[h]
      const thrown = ts.filter((t) => t.value !== 0)
      const held = (t: Throw) => t.value === 2 && !t.cross && !t.tossed
      const kind: SlotKind = thrown.length === 0 ? 'empty' : thrown.every(held) ? 'hold' : 'throw'
      slots[h].push({ kind, height: Math.max(0, ...thrown.map((t) => t.value)) })
    }
  })
  return { sync, beats: beats.length, slots }
}

// ── fitting the events onto the beats ──

export interface JmlChoreo {
  doc: EventChoreo
  /** Beats per second. */
  tempo: number
  /** Average dwell in beats, catch to throw, where the hand catches before throwing. */
  dwell: number
  /** Mean cost per throw event of the fit, in beats squared: 0 when every throw is on its beat. */
  misfit: number
  /** Which JML hand is hand 0. */
  hand0: JmlHand
}

const isCatch = (tr: JmlTransition) =>
  tr.type === 'catch' || tr.type === 'softcatch' || tr.type === 'grabcatch'
const throwsOf = (e: JmlEvent) => e.transitions.filter((tr) => tr.type === 'throw')
const wrap = (x: number, m: number) => ((x % m) + m) % m

/** Hand rest height the JML z is measured from, matching JL_HAND_BASE. */
export const JML_HAND_HEIGHT = 100

const round1 = (n: number) => Math.round(n * 10) / 10 || 0

// A miss (a throw with no event, an event on a beat that throws nothing, two
// events on one beat) costs as much as a throw two beats off.
const MISS = 4
// The weight of a flight that disagrees with its throw's height, per beat squared.
const FLIGHT = 0.5
// What fitting more periods into the loop, or the hands the other way round,
// costs: only enough to break a tie.
const PERIODS = 0.05
const SWAPPED = 0.01
// The most periods of its siteswap a loop is fitted with.
const MAX_PERIODS = 12
// A beat outside this many seconds is no juggling rhythm.
const BEAT_SECONDS = [0.08, 0.6] as const

/**
 * The choreography of a JML pattern on its base siteswap (or `pattern`,
 * when it has no <basepattern> or should be read as another rotation).
 */
export function jmlToChoreo(p: JmlPattern, pattern = p.base?.pattern): JmlChoreo {
  if (!pattern) throw new JmlError('no base siteswap')
  const ss = siteswapSlots(pattern)
  const { loop, events } = jmlTimeline(p)
  const flights = new Map<JmlEvent, number>()
  for (const [i, e] of events.entries()) {
    const ends = throwsOf(e).map(
      (tr) =>
        events
          .slice(i + 1)
          .find((c) => c.transitions.some((t2) => isCatch(t2) && t2.path === tr.path))?.t,
    )
    if (ends.length > 0 && ends.every((t) => t !== undefined)) {
      flights.set(e, Math.max(...ends.map((t) => t! - e.t)))
    }
  }

  let best: Fit | null = null
  for (let k = 1; k <= MAX_PERIODS; k++) {
    const beats = ss.beats * k
    if (beats % 2 === 1) continue
    const beat = loop / beats
    if (beat < BEAT_SECONDS[0] || beat > BEAT_SECONDS[1]) continue
    const slots = ss.slots.map((s) => Array.from({ length: k }, () => s).flat())
    for (const swapped of [false, true]) {
      const fit = fitBeats({ events, loop, beat, sync: ss.sync, slots, swapped, flights })
      const cost = fit.cost + PERIODS * (k - 1) + (swapped ? SWAPPED : 0)
      if (!best || cost < best.rank) best = { ...fit, rank: cost }
    }
  }
  if (!best) throw new JmlError(`no beat of ${pattern} fits a loop of ${loop} s`)
  return buildChoreo(best, events, loop)
}

interface FitInput {
  events: JmlEvent[]
  loop: number
  beat: number
  sync: boolean
  /** Per engine hand, its slots over the loop. */
  slots: { kind: SlotKind; height: number }[][]
  /** Whether hand 0 is the JML hand the siteswap's first throw is not normally in. */
  swapped: boolean
  flights: Map<JmlEvent, number>
}

interface Fit extends FitInput {
  t0: number
  cost: number
  rank: number
  nThrows: number
  hand0: JmlHand
  /** Per engine hand, the throw event at each slot that has one. */
  bySlot: Map<number, JmlEvent>[]
}

function fitBeats(input: FitInput): Omit<Fit, 'rank'> {
  const { events, loop, beat, sync, slots, swapped, flights } = input
  const B = slots[0].length
  const natural: JmlHand = sync ? 'left' : 'right'
  const other: JmlHand = natural === 'left' ? 'right' : 'left'
  const hand0 = swapped ? other : natural
  const jlHand = (h: number) => (h === 0 ? hand0 : hand0 === 'left' ? 'right' : 'left')
  const inLoop = (e: JmlEvent) => e.t >= 0 && e.t < loop
  const throwEvents = [0, 1].map((h) =>
    events.filter((e) => e.hand === jlHand(h) && inLoop(e) && throwsOf(e).length > 0),
  )
  const nThrows = throwEvents[0].length + throwEvents[1].length
  const offset = (h: number) => (sync ? 0 : h * beat)

  const assign = (t0: number) => {
    let cost = 0
    const bySlot = [new Map<number, JmlEvent>(), new Map<number, JmlEvent>()]
    const resid: number[] = []
    for (const h of [0, 1]) {
      for (const e of throwEvents[h]) {
        const rel = wrap(e.t - t0 - offset(h), loop) / beat
        const n = Math.round(rel / 2)
        const j = n % B
        cost += (rel - 2 * n) ** 2
        if (bySlot[h].has(j)) cost += MISS
        bySlot[h].set(j, e)
        if (slots[h][j].kind === 'empty') cost += MISS
        const f = flights.get(e)
        if (f !== undefined) resid.push(slots[h][j].height - f / beat)
      }
      slots[h].forEach((slot, j) => {
        if (slot.kind === 'throw' && !bySlot[h].has(j)) cost += MISS
      })
    }
    // the heights fit the flights, less a dwell common to all
    const mean = resid.reduce((a, b) => a + b, 0) / (resid.length || 1)
    for (const r of resid) cost += FLIGHT * (r - mean) ** 2
    return { cost: nThrows ? cost / nThrows : cost, bySlot }
  }
  let best = { t0: 0, ...assign(0) }
  const steps = Math.round(loop / beat) * 50
  for (let s = 1; s < steps; s++) {
    const t0 = (s / steps) * loop
    const a = assign(t0)
    if (a.cost < best.cost - 1e-9) best = { t0, ...a }
  }
  return { ...input, ...best, nThrows, hand0 }
}

function buildChoreo(fit: Fit, events: JmlEvent[], loop: number): JmlChoreo {
  const { beat, sync, slots, t0, bySlot, hand0 } = fit
  const B = slots[0].length
  const mirror = hand0 === 'right' ? 1 : -1
  const jlHand = (h: number) => (h === 0 ? hand0 : hand0 === 'left' ? 'right' : 'left')
  const handEvents = [0, 1].map((h) => events.filter((e) => e.hand === jlHand(h)))
  const posOf = (e: { x: number; y: number; z: number }): Vec3 => [
    round1(mirror * e.x),
    round1(e.y),
    round1(JML_HAND_HEIGHT + e.z),
  ]
  // The hand's position at time t: its events' positions, linear between.
  const positionAt = (h: number, t: number): Vec3 => {
    const es = handEvents[h]
    const after = es.findIndex((e) => e.t >= t)
    if (after <= 0) throw new JmlError('time outside the timeline')
    const [a, b] = [es[after - 1], es[after]]
    const u = b.t === a.t ? 0 : (t - a.t) / (b.t - a.t)
    return posOf({ x: a.x + u * (b.x - a.x), y: a.y + u * (b.y - a.y), z: a.z + u * (b.z - a.z) })
  }
  const slotTime = (h: number, j: number) => t0 + (sync ? 2 * j : 2 * j + h) * beat

  const dwells: number[] = []
  const perHand = [0, 1].map((h) => {
    // each slot's time, its throw event's when it has one, in the loop from t0
    const at = slots[h].map((_, j) => {
      const tSlot = slotTime(h, j)
      const e = bySlot[h].get(j)
      if (!e) return { t: tSlot, e }
      return { t: tSlot + wrap(e.t - tSlot + loop / 2, loop) - loop / 2, e }
    })
    // the hand's way into each slot: from the previous slot's throw to this one's
    return slots[h].map((_, j) => {
      const prevT = j === 0 ? at[B - 1].t - loop : at[j - 1].t
      const { t, e } = at[j]
      const between = handEvents[h].filter((x) => x.t > prevT + 1e-9 && x.t < t - 1e-9)
      const ci = between.findLastIndex((x) => x.transitions.some(isCatch))
      let cat: Vec3
      let before: JmlEvent[]
      let after: JmlEvent[]
      if (ci >= 0) {
        cat = posOf(between[ci])
        before = between.slice(0, ci)
        after = between.slice(ci + 1)
        if (e) dwells.push((t - between[ci].t) / beat)
      } else {
        // a hold or an empty beat: its "catch" is where the hand is halfway
        const mid = (prevT + t) / 2
        cat = positionAt(h, mid)
        before = between.filter((x) => x.t < mid)
        after = between.filter((x) => x.t >= mid)
      }
      return { thr: e ? posOf(e) : positionAt(h, t), cat, before, after }
    })
  })
  const doc: EventChoreo = {
    period: 2 * B,
    events: perHand.map((ways) =>
      ways.map((w, j): ChoreoEvent => ({
        thr: w.thr,
        cat: w.cat,
        carryVia: w.after.map(posOf),
        // the empty hand's way after this throw is the next slot's way in
        emptyVia: ways[(j + 1) % B].before.map(posOf),
      })),
    ),
  }
  const dwell = dwells.length ? dwells.reduce((a, b) => a + b, 0) / dwells.length : 1
  return {
    doc,
    tempo: Math.round(100 / beat) / 100,
    dwell: Math.round(dwell * 100) / 100,
    misfit: Math.round(fit.cost * 1000) / 1000,
    hand0,
  }
}
