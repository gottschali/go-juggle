import { dwellBeatsToPct, type EventChoreo } from '@gojuggle/animator-core'
import {
  JmlError,
  jmlToChoreo,
  siteswapSlots,
  type JmlEvent,
  type JmlHand,
  type JmlPattern,
  type JmlTransition,
  type SiteswapSlots,
} from '@gojuggle/jif-io'

// Recover hand motion from front-view Juggling Lab GIFs. A held disc marks
// the hand. Gravity identifies flights. The arms, drawn as Juggling Lab bends
// them, and the siteswap identify the hand, and the arms alone show the empty
// hand's way. Feed the resulting events to jmlToChoreo for beat alignment.
// The view gives no depth.

/** One frame's pixels, RGBA, as a canvas's getImageData gives them. */
export interface GifFrame {
  width: number
  height: number
  data: Uint8ClampedArray | Uint8Array
}

/** A Juggling Lab GIF read as a movement for the editor (like jmlImport's JmlImport). */
export interface GifImport {
  doc: EventChoreo
  /** Beats per second, in real time (the GIFs play slowed down). */
  tempo: number
  /** The dwell on the animator's 0-100 dwell control. */
  dwellPct: number
  /** Whether the throws land well off the siteswap's beats (the wrong siteswap, or a misread). */
  offBeat: boolean
  balls: number
  /** How much slower than real time the GIF plays. */
  slowdown: number
}

// Juggling Lab's juggler (Juggler.java), in cm: the shoulders this far
// either side of the middle and this far above the hands' rest height.
const SHOULDER_HALF_WIDTH_CM = 23
const SHOULDER_ABOVE_HANDS_CM = 40
// The upper arm and the forearm, each this long, and the hands this far in
// front of the shoulders.
const ARM_CM = 41
const HANDS_IN_FRONT_CM = 30
const G_CM_S2 = 980
// Mean misfit per throw, in beats squared, above which the throws are off the beat (jmlImport's).
const OFF_BEAT_MISFIT = 0.3

type Px = [number, number]

// ── pixels ──

/** A prop's colour: well saturated, unlike the white ground and the black and grey lines. */
const isProp = (d: GifFrame['data'], i: number) =>
  Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 80
/** The juggler's lines: dark and grey. */
const isDark = (d: GifFrame['data'], i: number) => d[i] + d[i + 1] + d[i + 2] < 420 && !isProp(d, i)

/** The connected parts of a mask (8-neighbours), as lists of pixel indices. */
function components(mask: Uint8Array, w: number, h: number): number[][] {
  const seen = new Uint8Array(mask.length)
  const out: number[][] = []
  const stack: number[] = []
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || seen[s]) continue
    const part: number[] = []
    seen[s] = 1
    stack.push(s)
    while (stack.length) {
      const p = stack.pop()!
      part.push(p)
      const x = p % w
      const y = (p - x) / w
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
          const q = ny * w + nx
          if (mask[q] && !seen[q]) {
            seen[q] = 1
            stack.push(q)
          }
        }
      }
    }
    out.push(part)
  }
  return out
}

const centroid = (pix: number[], w: number): Px => {
  let sx = 0
  let sy = 0
  for (const p of pix) {
    sx += p % w
    sy += Math.floor(p / w)
  }
  return [sx / pix.length, sy / pix.length]
}

/** The mask grown by a pixel: it closes the outline of a ball drawn over another. */
function grown(mask: Uint8Array, w: number): Uint8Array {
  const out = mask.slice()
  for (let p = mask.indexOf(1); p >= 0; p = mask.indexOf(1, p + 1)) {
    const x = p % w
    if (x > 0) out[p - 1] = 1
    if (x < w - 1) out[p + 1] = 1
    if (p >= w) out[p - w] = 1
    if (p + w < mask.length) out[p + w] = 1
  }
  return out
}

/** Splits a blob of `k` overlapping balls of a diameter into their centres, spread along its long axis. */
function splitBlob(pix: number[], w: number, k: number, diameter: number): Px[] {
  const [cx, cy] = centroid(pix, w)
  let sxx = 0
  let sxy = 0
  let syy = 0
  for (const p of pix) {
    const [x, y] = [(p % w) - cx, Math.floor(p / w) - cy]
    sxx += x * x
    sxy += x * y
    syy += y * y
  }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy)
  const [ux, uy] = [Math.cos(angle), Math.sin(angle)]
  let lo = Infinity
  let hi = -Infinity
  for (const p of pix) {
    const u = ((p % w) - cx) * ux + (Math.floor(p / w) - cy) * uy
    lo = Math.min(lo, u)
    hi = Math.max(hi, u)
  }
  // the outer balls end where the blob does
  const from = lo + diameter / 2
  const step = Math.max(0, hi - lo + 1 - diameter) / (k - 1)
  return Array.from({ length: k }, (_, i) => {
    const u = from + i * step
    return [cx + u * ux, cy + u * uy]
  })
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length ? s[Math.floor(s.length / 2)] : NaN
}

// ── the juggler ──

interface Figure {
  /** Dark in (nearly) every frame: the head and torso. */
  still: Uint8Array
  /** The shoulders on the screen, the juggler's right first (on the left of the picture: it faces us). */
  shoulders: [Px, Px]
  pxPerCm: number
  /** The middle, and the hands' rest height, on the screen. */
  middleX: number
  restY: number
}

function readFigure(frames: GifFrame[]): Figure {
  const { width: w, height: h } = frames[0]
  const count = new Uint16Array(w * h)
  for (const f of frames) for (let p = 0; p < w * h; p++) if (isDark(f.data, 4 * p)) count[p]++
  // Dark in most frames: balls fly over the torso's lines in some.
  const still = new Uint8Array(w * h)
  for (let p = 0; p < w * h; p++) still[p] = count[p] >= 0.5 * frames.length ? 1 : 0
  // the torso's top line: the first row with a long run of still pixels,
  // a few pixels' gap allowed
  for (let y = 0; y < h; y++) {
    let longest = 0
    let first = -1
    let last = -1
    let runStart = -1
    let lastStill = -10
    for (let x = 0; x < w; x++) {
      if (!still[y * w + x]) continue
      if (x - lastStill > 5) runStart = x
      lastStill = x
      if (x - runStart > longest) [longest, first, last] = [x - runStart, runStart, x]
    }
    if (longest > 0.25 * w) {
      const pxPerCm = (last - first) / (2 * SHOULDER_HALF_WIDTH_CM)
      return {
        still,
        shoulders: [
          [first, y],
          [last, y],
        ],
        pxPerCm,
        middleX: (first + last) / 2,
        restY: y + SHOULDER_ABOVE_HANDS_CM * pxPerCm,
      }
    }
  }
  throw new Error('no juggler in the GIF: no torso found')
}

/**
 * Where Juggling Lab draws the elbow of the arm from `shoulder` to `hand`:
 * straight down from the arm's line, as far as its length bends it.
 */
function elbowOf(shoulder: Px, hand: Px, pxPerCm: number): Px {
  const dx = (hand[0] - shoulder[0]) / pxPerCm
  const up = (shoulder[1] - hand[1]) / pxPerCm
  const reach = Math.hypot(dx, up, HANDS_IN_FRONT_CM)
  // out of reach, the arm is one straight line
  if (reach >= 2 * ARM_CM) return [(shoulder[0] + hand[0]) / 2, (shoulder[1] + hand[1]) / 2]
  const bend = Math.sqrt(ARM_CM ** 2 - (reach / 2) ** 2)
  const level = Math.hypot(dx, HANDS_IN_FRONT_CM)
  const along = 0.5 + (bend * up) / (reach * level)
  const drop = (bend * level) / reach
  return [shoulder[0] + dx * along * pxPerCm, shoulder[1] - up * 0.5 * pxPerCm + drop * pxPerCm]
}

/**
 * How much of the arm from `shoulder` to `hand` is drawn in a frame: the
 * share of dark pixels along it, what a ball covers left out.
 */
function armReach(f: GifFrame, shoulder: Px, hand: Px, pxPerCm: number): number {
  const { width: w, height: h, data } = f
  const darkNear = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx
        const ny = y + dy
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && isDark(data, 4 * (ny * w + nx))) return true
      }
    return false
  }
  const along = (a: Px, b: Px) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2))
    let hit = 0
    let seen = 0
    for (let i = 0; i <= n; i++) {
      const x = Math.round(a[0] + ((b[0] - a[0]) * i) / n)
      const y = Math.round(a[1] + ((b[1] - a[1]) * i) / n)
      if (x >= 0 && y >= 0 && x < w && y < h && isProp(data, 4 * (y * w + x))) continue
      seen++
      if (darkNear(x, y)) hit++
    }
    return seen ? hit / seen : 0
  }
  const elbow = elbowOf(shoulder, hand, pxPerCm)
  return (along(shoulder, elbow) + along(elbow, hand)) / 2
}

// An arm this much drawn may be the hand's; the most places followed in a frame.
const ARM_DRAWN = 0.7
const MOST_HANDS = 60

/**
 * An empty hand's way over `frames`, from where it threw to where it catches
 * next: in each frame the end of an arm that is drawn there, those that make
 * the smoothest way. A frame that shows none (a ball covers it) is null.
 */
function followHand(
  frames: GifFrame[],
  fig: Figure,
  shoulder: Px,
  from: Px,
  to: Px,
): (Px | null)[] {
  type Place = { at: Px; cost: number; before: Place | null }
  // cm moved in a frame, squared, against how little of the arm is drawn
  const step = (a: Px, b: Px, n: number) =>
    ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) / (fig.pxPerCm ** 2 * n * 100)
  let last: Place[] = [{ at: from, cost: 0, before: null }]
  let lastFrame = -1
  const frameOf = new Map<Place, number>()
  const nextOf = (at: Px, cost: number, i: number): Place => {
    let best = last[0]
    let least = Infinity
    for (const p of last) {
      const c = p.cost + step(p.at, at, i - lastFrame)
      if (c < least) [best, least] = [p, c]
    }
    return { at, cost: least + cost, before: best }
  }
  frames.forEach((f, i) => {
    const drawn: { at: Px; off: number }[] = []
    for (let p = 0; p < f.width * f.height; p++) {
      if (fig.still[p] || !isDark(f.data, 4 * p)) continue
      const at: Px = [p % f.width, Math.floor(p / f.width)]
      const reach = armReach(f, shoulder, at, fig.pxPerCm)
      if (reach >= ARM_DRAWN) drawn.push({ at, off: 1 - reach })
    }
    if (drawn.length === 0) return
    drawn.sort((a, b) => a.off - b.off)
    const places = drawn.slice(0, MOST_HANDS).map(({ at, off }) => nextOf(at, 4 * off, i))
    for (const p of places) frameOf.set(p, i)
    last = places
    lastFrame = i
  })
  const out: (Px | null)[] = frames.map(() => null)
  for (let p = nextOf(to, 0, frames.length).before; p; p = p.before) {
    const i = frameOf.get(p)
    if (i !== undefined) out[i] = p.at
  }
  return out
}

// ── the balls ──

/** The balls' centres in each frame, and a ball's diameter (px). Balls held together are one. */
function findBalls(frames: GifFrame[]): { balls: Px[][]; diameter: number } {
  const blobs = frames.map((f) => {
    const mask = new Uint8Array(f.width * f.height)
    for (let p = 0; p < mask.length; p++) mask[p] = isProp(f.data, 4 * p) ? 1 : 0
    return components(grown(mask, f.width), f.width, f.height).filter((c) => c.length >= 20)
  })
  const area = median(blobs.flat().map((b) => b.length))
  if (!Number.isFinite(area)) throw new Error('no balls in the GIF')
  const diameter = 2 * Math.sqrt(area / Math.PI)
  const balls = blobs.map((bs, i) =>
    bs.flatMap((b) => {
      const w = frames[i].width
      if (b.length < 0.4 * area) return []
      // a blob a little larger than a ball is already two of them
      const k = b.length < 1.08 * area ? 1 : Math.max(2, Math.round(b.length / area))
      return k === 1 ? [centroid(b, w)] : splitBlob(b, w, k, diameter)
    }),
  )
  return { balls, diameter }
}

/**
 * Each ball's centre frame by frame, over `length` frames from `start` (the
 * GIF repeating), following each ball from where it was going. A ball that
 * isn't seen is with one near where it was heading (two held in a hand are
 * drawn as one), or else kept on its way.
 */
function follow(
  balls: Px[][],
  count: number,
  start: number,
  length: number,
  diameter: number,
): Px[][] {
  const N = balls.length
  const tracks: Px[][] = balls[start].slice(0, count).map((p) => [p])
  for (let i = 1; i < length; i++) {
    const seen = balls[(start + i) % N]
    const guess = tracks.map((t): Px => {
      const a = t[t.length - 1]
      const b = t.length > 1 ? t[t.length - 2] : a
      return [2 * a[0] - b[0], 2 * a[1] - b[1]]
    })
    const pairs: [number, number, number][] = []
    guess.forEach((g, ti) =>
      seen.forEach((s, si) => pairs.push([(g[0] - s[0]) ** 2 + (g[1] - s[1]) ** 2, ti, si])),
    )
    pairs.sort((a, b) => a[0] - b[0])
    const takenT = new Set<number>()
    const takenS = new Set<number>()
    const next: (Px | null)[] = tracks.map(() => null)
    for (const [, ti, si] of pairs) {
      if (takenT.has(ti) || takenS.has(si)) continue
      takenT.add(ti)
      takenS.add(si)
      next[ti] = seen[si]
    }
    for (const [d, ti, si] of pairs) if (d <= diameter ** 2) next[ti] ??= seen[si]
    tracks.forEach((t, ti) => t.push(next[ti] ?? guess[ti]))
  }
  return tracks
}

/**
 * The least-squares parabola through track[from..to] (x straight, y
 * quadratic in the frame), of curvature `g` (px/frame², y down) when given:
 * where it puts frame k, how far its worst point is off it, and its curvature.
 */
function fitParabola(track: Px[], from: number, to: number, g?: number) {
  const ks = Array.from({ length: to - from + 1 }, (_, i) => i)
  const n = ks.length
  const sum = (f: (k: number, i: number) => number) => ks.reduce((a, k, i) => a + f(k, i), 0)
  const xs = ks.map((k) => track[from + k][0])
  const ys = ks.map((k) => track[from + k][1])
  const [s1, s2] = [sum((k) => k), sum((k) => k * k)]
  // a straight line through (k, v): v = p + q k
  const line = (vs: number[]) => {
    const [sv, skv] = [sum((_, i) => vs[i]), sum((k, i) => k * vs[i])]
    const q = (n * skv - s1 * sv) / (n * s2 - s1 * s1)
    return [(sv - q * s1) / n, q]
  }
  const [xa, xb] = line(xs)
  let y: (k: number) => number
  let curve: number
  if (g !== undefined) {
    const [ya, yb] = line(ys.map((v, i) => v - (g / 2) * ks[i] ** 2))
    y = (k) => ya + yb * k + (g / 2) * k * k
    curve = g
  } else {
    // y = c + d k + e k², by Cramer's rule on the normal equations
    const [s3, s4] = [sum((k) => k ** 3), sum((k) => k ** 4)]
    const [sy, sky, skky] = [
      sum((_, i) => ys[i]),
      sum((k, i) => k * ys[i]),
      sum((k, i) => k * k * ys[i]),
    ]
    const det3 = (m: number[]) =>
      m[0] * (m[4] * m[8] - m[5] * m[7]) -
      m[1] * (m[3] * m[8] - m[5] * m[6]) +
      m[2] * (m[3] * m[7] - m[4] * m[6])
    const D = det3([n, s1, s2, s1, s2, s3, s2, s3, s4])
    const c = det3([sy, s1, s2, sky, s2, s3, skky, s3, s4]) / D
    const d = det3([n, sy, s2, s1, sky, s3, s2, skky, s4]) / D
    const e = det3([n, s1, sy, s1, s2, sky, s2, s3, skky]) / D
    y = (k) => c + d * k + e * k * k
    curve = 2 * e
  }
  const at = (frame: number): Px => [xa + xb * (frame - from), y(frame - from)]
  const off = Math.max(
    ...ks.map((k, i) => Math.hypot(xs[i] - at(from + k)[0], ys[i] - at(from + k)[1])),
  )
  return { at, off, curve }
}

/**
 * Gravity on the screen, px/frame²: the curvature most short stretches of
 * the tracks share. Every flight has it exactly; the holds, each their own.
 */
function gravityOf(tracks: Px[][]): number {
  const curves: number[] = []
  for (const t of tracks)
    for (let i = 0; i + 6 < t.length; i++) {
      const f = fitParabola(t, i, i + 6)
      if (f.off <= 1 && f.curve > 0.2) curves.push(f.curve)
    }
  let best: number[] = []
  for (const c of curves) {
    const near = curves.filter((d) => Math.abs(d - c) <= 0.1 * c)
    if (near.length > best.length) best = near
  }
  return median(best)
}

/** A ball in a hand: the frames of its catch and its throw, the first and last in the hand. */
interface Carry {
  track: number
  hand: JmlHand
  from: number
  to: number
}

// What following a ball costs: a frame in the air where an arm ends at the
// ball or it doesn't fall as gravity has it, a frame in a hand whose arm
// doesn't end there (up to 1), and each change between them.
const AIR = 0.15
const AIR_AT_HAND = 0.35
const NOT_FALLING = 1.2
const LET_GO = 0.6
const HAND_OVER = 2

/** How often (seconds) a ball that is never thrown is read. */
const HOLD_EVERY_S = 0.1

/**
 * Where a ball is in each frame, a hand or the air, by the cheapest way
 * through: `reach` is how much of an arm (0 the right one) to the ball is
 * drawn. A carry can bend as a flight does, and a flight can pass a hand, so
 * neither the arms nor gravity (`g`, px/frame²) tell alone.
 */
function carriesOf(
  track: Px[],
  index: number,
  reach: (side: number, frame: number) => number,
  g: number,
): Carry[] {
  const T = track.length
  // Even, and long enough that a ball held still is a few pixels, `still`, off a fall.
  const span = Math.min(10, Math.max(4, 2 * Math.round(Math.sqrt(24 / g) / 2)))
  const still = (g * span * span) / 12
  const falls = (from: number) =>
    from >= 0 && from + span < T ? fitParabola(track, from, from + span, g).off : Infinity
  // in the right hand, in the left one, in the air
  const PLACES = [0, 1, 2]
  const change = (r: number, s: number) => (r === s ? 0 : r === 2 || s === 2 ? LET_GO : HAND_OVER)
  let cost = [0, 0, 0]
  const came: number[][] = []
  for (let i = 0; i < T; i++) {
    const arms = [reach(0, i), reach(1, i)]
    // the ball's way before, around or after the frame: a flight starts and ends abruptly
    const off = Math.min(falls(i - span), falls(i - span / 2), falls(i))
    const here = [
      1 - arms[0],
      1 - arms[1],
      AIR +
        AIR_AT_HAND * Math.max(...arms) +
        NOT_FALLING * Math.min(1, Math.max(0, (off / still - 0.35) / 0.5)),
    ]
    const from = PLACES.map((s) =>
      PLACES.reduce((a, r) => (cost[r] + change(r, s) < cost[a] + change(a, s) ? r : a), s),
    )
    cost = from.map((r, s) => cost[r] + change(r, s) + here[s])
    came.push(from)
  }
  let state = cost.indexOf(Math.min(...cost))
  const states: number[] = []
  for (let i = T - 1; i >= 0; i--) {
    states[i] = state
    state = came[i][state]
  }
  const out: Carry[] = []
  for (let i = 0; i < T; i++) {
    if (states[i] === 2) continue
    if (i > 0 && states[i - 1] === states[i]) out[out.length - 1].to = i
    else out.push({ track: index, hand: states[i] === 0 ? 'right' : 'left', from: i, to: i })
  }
  // one cut off by the start or the end is no whole carry, but one held all along is
  return out.filter((c) => c.from > 0 === c.to < T - 1)
}

// ── the beats and the hands ──

/** The throws of one hand at one moment, as read. */
interface ThrowGroup {
  /** When, in beats. */
  t: number
  hand: JmlHand
  count: number
  /** The longest of their flights, in beats. */
  flight: number
  /** How many land in the other hand. */
  crosses: number
}

// What a throw and a beat that don't agree cost, against a throw a beat off (1).
const MISSED = 4
const MISSED_HOLD = 0.3
const WRONG_COUNT = 1
const WRONG_SIDE = 2
const FLIGHT_OFF = 0.3

/**
 * The beats the throws are at, by their order in each hand: a juggler throws
 * well off the siteswap's even beats, but each hand in its order, as high and
 * to the hand it says. Per group its beat (or null, for one the siteswap
 * doesn't have), and what the fit costs per throw.
 */
function alignThrows(groups: ThrowGroup[], pattern: string, loop: number) {
  const ss = siteswapSlots(pattern)
  const hands = [0, 1].map((h) =>
    Array.from({ length: loop / 2 }, (_, j) => ({
      ...ss.slots[h][j % ss.slots[h].length],
      beat: 2 * j + (ss.sync ? 0 : h),
    })).filter((s) => s.kind !== 'empty'),
  )
  let best = { cost: Infinity, beats: [] as (number | null)[] }
  for (const right of [0, 1])
    for (let t0 = 0; t0 < loop; t0 += 0.25) {
      const beats: (number | null)[] = groups.map(() => null)
      let cost = 0
      for (const h of [0, 1]) {
        const own = groups.flatMap((g, i) => ((g.hand === 'right') === (h === right) ? [i] : []))
        const way = alignHand(
          own.map((i) => ({ ...groups[i], t: groups[i].t + t0 })),
          hands[h],
          loop,
        )
        cost += way.cost
        own.forEach((i, k) => (beats[i] = way.beats[k]))
        if (cost >= best.cost) break
      }
      if (cost < best.cost) best = { cost, beats }
    }
  return { ...best, cost: best.cost / Math.max(1, groups.length) }
}

type HandBeat = SiteswapSlots['slots'][number][number] & { beat: number }

/** One hand's throws on its beats, in order, round the loop: the cheapest way. */
function alignHand(groups: ThrowGroup[], slots: HandBeat[], loop: number) {
  const [G, S] = [groups.length, slots.length]
  const missed = (s: HandBeat) => (s.kind === 'hold' ? MISSED_HOLD : MISSED)
  let best = {
    cost: G * MISSED + slots.reduce((a, s) => a + missed(s), 0),
    beats: groups.map((): number | null => null),
  }
  if (G === 0 || S === 0) return best
  // from each beat near the first throw on, a loop of them
  for (let r = -S; r < 2 * S; r++) {
    const slotAt = (j: number) => {
      const k = r + j
      const turn = Math.floor(k / S)
      return { s: slots[k - turn * S], beat: slots[k - turn * S].beat + turn * loop }
    }
    if (Math.abs(slotAt(0).beat - groups[0].t) > 3) continue
    // cost[i][j]: the first i throws on the first j beats
    const cost = Array.from({ length: G + 1 }, () => new Array<number>(S + 1).fill(Infinity))
    const step = cost.map((row) => row.map(() => 0))
    cost[0][0] = 0
    for (let i = 0; i <= G; i++)
      for (let j = 0; j <= S; j++) {
        const to = (c: number, how: number) => {
          if (c < cost[i][j]) [cost[i][j], step[i][j]] = [c, how]
        }
        if (i > 0) to(cost[i - 1][j] + MISSED, 1)
        if (j === 0) continue
        const { s, beat } = slotAt(j - 1)
        to(cost[i][j - 1] + missed(s), 2)
        if (i === 0) continue
        const g = groups[i - 1]
        to(
          cost[i - 1][j - 1] +
            (g.t - beat) ** 2 +
            (s.count === g.count ? 0 : WRONG_COUNT) +
            WRONG_SIDE * Math.min(1, Math.abs(s.crosses - g.crosses)) +
            FLIGHT_OFF * (g.flight + 1 - s.height) ** 2,
          3,
        )
      }
    if (cost[G][S] >= best.cost) continue
    const beats: (number | null)[] = groups.map(() => null)
    for (let [i, j] = [G, S]; i > 0 || j > 0;) {
      const k = step[i][j]
      if (k === 3) beats[i - 1] = slotAt(j - 1).beat
      if (k !== 2) i--
      if (k !== 1) j--
    }
    best = { cost: cost[G][S], beats }
  }
  return best
}

// ── the reading ──

/**
 * Reads a Juggling Lab GIF of `pattern` (its frames, and the seconds each
 * shows) as a movement for the choreography editor. Throws an Error saying
 * why when it can't.
 */
export function readJugglingGif(
  frames: GifFrame[],
  gifSeconds: number,
  pattern: string,
): GifImport {
  if (frames.length < 8) throw new Error('too few frames in the GIF')
  const fig = readFigure(frames)
  const { balls, diameter } = findBalls(frames)
  const count = siteswapSlots(pattern).props
  const N = frames.length
  // Several loops from the frame that shows every ball furthest from the
  // others (not one where a multiplex is just parting), a loop in the middle
  // read: enough that its flights and holds begin and end in what is followed.
  const nearest = (b: Px[]) =>
    Math.min(...b.flatMap((p, i) => b.slice(0, i).map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))))
  let start = -1
  balls.forEach((b, i) => {
    if (b.length !== count) return
    if (start < 0 || nearest(b) > nearest(balls[start])) start = i
  })
  if (start < 0) throw new Error(`the GIF never shows the ${count} balls of ${pattern}`)
  const loops = Math.max(3, Math.ceil(150 / N))
  const tracks = follow(balls, count, start, loops * N + 1, diameter)
  const g = gravityOf(tracks)
  if (!Number.isFinite(g)) throw new Error('no ball flies in the GIF')
  // gravity and the juggler's size set the real time a frame takes
  const secondsPerFrame = Math.sqrt(g / (G_CM_S2 * fig.pxPerCm))
  return readCarries()

  function readCarries(): GifImport {
    const carries = tracks.flatMap((track, i) =>
      carriesOf(
        track,
        i,
        (side, frame) =>
          armReach(frames[(start + frame) % N], fig.shoulders[side], track[frame], fig.pxPerCm),
        g,
      ),
    )
    const W0 = Math.floor(loops / 2) * N // the read loop: frames W0 .. W0 + N of the tracks
    const inLoop = (frame: number) => frame >= W0 && frame < W0 + N
    if (!carries.some((c) => inLoop(c.to))) throw new Error('no throw found in the GIF')

    // ── the JML pattern: catches, holds and throws in the read loop ──
    const toCm = (p: Px) => ({
      x: (fig.middleX - p[0]) / fig.pxPerCm,
      y: 0,
      z: (fig.restY - p[1]) / fig.pxPerCm,
    })
    // path ids: a ball's track, 1-based; after a loop each track is where another began
    const perm = tracks.map((t) => {
      const end = t[W0 + N]
      let best = 0
      let bd = Infinity
      tracks.forEach((u, j) => {
        const d = (u[W0][0] - end[0]) ** 2 + (u[W0][1] - end[1]) ** 2
        if (d < bd) [bd, best] = [d, j]
      })
      return best
    })
    // perm[k] = j: track k ends the loop where track j began, so track j's
    // events, a loop on, are track k's: path j + 1 goes to k + 1
    const cycles = permCycles(
      perm.map((j, k) => [j, k] as const),
      count,
    )
    const events: JmlEvent[] = []
    const loopSeconds = N * secondsPerFrame
    const add = (frame: number, hand: JmlHand, track: number, type: JmlTransition['type']) => {
      if (!inLoop(frame)) return
      const t = (frame - W0) * secondsPerFrame
      const same = events.find(
        (e) =>
          e.hand === hand &&
          Math.abs(e.t - t) < secondsPerFrame / 2 &&
          e.transitions[0]?.type === type,
      )
      const tr: JmlTransition = { type, path: track + 1 }
      if (same) same.transitions.push(tr)
      else events.push({ ...toCm(tracks[track][frame]), t, juggler: 1, hand, transitions: [tr] })
    }
    for (const c of carries) {
      const { hand } = c
      if (c.from === 0) {
        const step = Math.max(2, Math.round(HOLD_EVERY_S / secondsPerFrame))
        for (let k = W0; k < W0 + N; k += step) add(k, hand, c.track, 'holding')
        continue
      }
      add(c.from, hand, c.track, 'catch')
      for (const u of [1 / 3, 2 / 3]) {
        const k = Math.round(c.from + u * (c.to - c.from))
        if (k > c.from && k < c.to) add(k, hand, c.track, 'holding')
      }
      add(c.to, hand, c.track, 'throw')
    }
    addEmptyWays()
    events.sort((a, b) => a.t - b.t)
    const off = ontoBeats(events)
    const jml: JmlPattern = {
      jugglers: 1,
      paths: count,
      symmetries: [{ type: 'delay', pperm: cycles, delay: loopSeconds }],
      events,
    }
    try {
      const c = jmlToChoreo(jml, pattern)
      return {
        doc: c.doc,
        tempo: c.tempo,
        dwellPct: Math.round(Math.min(100, Math.max(0, dwellBeatsToPct(c.dwell)))),
        offBeat: Math.max(off, c.misfit) > OFF_BEAT_MISFIT,
        balls: count,
        slowdown: Math.round((gifSeconds / secondsPerFrame) * 100) / 100,
      }
    } catch (err) {
      if (err instanceof JmlError)
        throw new Error(`The GIF doesn't fit ${pattern}: ${err.message}`, { cause: err })
      throw err
    }

    /** Adds where each hand passes, empty, from a throw to its next catch, read off its arm. */
    function addEmptyWays() {
      for (const [side, hand] of (['right', 'left'] as const).entries()) {
        const held = carries
          .filter((c) => inLoop(c.from) && c.hand === hand)
          .sort((a, b) => a.from - b.from)
        held.forEach((c, i) => {
          const next = held[(i + 1) % held.length]
          const catchFrame = next.from + (i + 1 === held.length ? N : 0)
          // a prop the hand still holds, or no time to go anywhere else
          if (held.some((h) => h.from <= c.to && h.to > c.to) || catchFrame - c.to < 4) return
          const way = followHand(
            Array.from(
              { length: catchFrame - c.to - 1 },
              (_, k) => frames[(start + c.to + 1 + k) % N],
            ),
            fig,
            fig.shoulders[side],
            tracks[c.track][c.to],
            tracks[next.track][next.from],
          )
          for (const u of [1 / 4, 1 / 2, 3 / 4]) {
            const k = Math.round(u * (catchFrame - c.to)) - 1
            const at = way[k]
            if (!at) continue
            const t = ((c.to + 1 + k - W0) % N) * secondsPerFrame
            events.push({ ...toCm(at), t, juggler: 1, hand, transitions: [] })
          }
        })
      }
    }

    /**
     * Moves each hand's events in time so that its throws are on their beats
     * (alignThrows), the ones between with them. Returns what the fit costs.
     */
    function ontoBeats(events: JmlEvent[]): number {
      joinThrows(events)
      const period = siteswapSlots(pattern).beats
      let best: { cost: number; loop: number; at: (number | null)[] } | null = null
      for (let loop = period; loopSeconds / loop >= 0.08; loop += period) {
        if (loopSeconds / loop > 0.6) continue
        const { cost, beats } = alignThrows(groupsAt(loop), pattern, loop)
        if (!best || cost < best.cost) best = { cost, loop, at: beats }
      }
      if (!best) throw new Error(`no beat of ${pattern} fits the GIF's loop`)
      const { cost, loop, at: beats } = best
      const beat = loopSeconds / loop
      const groups = groupsAt(loop)
      // a throw the siteswap doesn't have is a hand moving as a ball falls
      const thrown = events.filter((e) => e.transitions[0]?.type === 'throw')
      for (const [i, e] of thrown.entries()) {
        if (beats[i] !== null) continue
        for (const tr of e.transitions) {
          const caught = events
            .flatMap((c) =>
              c.transitions.map((u) => ({ u, wait: (c.t - e.t + loopSeconds) % loopSeconds })),
            )
            .filter(({ u }) => u.type === 'catch' && u.path === tr.path)
            .sort((a, b) => a.wait - b.wait)[0]
          if (caught && caught.wait < beat) caught.u.type = 'holding'
          tr.type = 'holding'
        }
      }
      for (const hand of ['left', 'right'] as const) {
        const marks = groups.flatMap((g, i) =>
          g.hand === hand && beats[i] !== null ? [{ from: g.t, to: beats[i] }] : [],
        )
        if (marks.length === 0) continue
        const around = [
          { from: marks[marks.length - 1].from - loop, to: marks[marks.length - 1].to - loop },
          ...marks,
          { from: marks[0].from + loop, to: marks[0].to + loop },
        ]
        for (const e of events) {
          if (e.hand !== hand) continue
          const t = e.t / beat
          const i = Math.max(
            1,
            around.findIndex((m) => m.from >= t - 1e-9),
          )
          const [a, b] = [around[i - 1], around[i]]
          const moved = a.to + ((t - a.from) / (b.from - a.from)) * (b.to - a.to)
          const turns = Math.floor(moved / loop)
          e.t = (moved - turns * loop) * beat
          // in the loop after, each ball is where another was, and before the other way
          if (turns !== 0)
            for (const tr of e.transitions)
              tr.path = 1 + (turns > 0 ? perm[tr.path - 1] : perm.indexOf(tr.path - 1))
        }
      }
      events.sort((a, b) => a.t - b.t)
      return cost

      function groupsAt(loop: number): ThrowGroup[] {
        const beat = loopSeconds / loop
        return events
          .filter((e) => e.transitions[0]?.type === 'throw')
          .map((e) => {
            const frame = W0 + Math.round(e.t / secondsPerFrame)
            const landings = e.transitions.flatMap(
              (tr) => carries.find((c) => c.track === tr.path - 1 && c.from > frame) ?? [],
            )
            const flight =
              (Math.max(0, ...landings.map((c) => c.from - frame)) * secondsPerFrame) / beat
            const crosses = landings.filter((c) => c.hand !== e.hand).length
            return { t: e.t / beat, hand: e.hand, count: e.transitions.length, flight, crosses }
          })
      }
    }

    /** Joins a hand's throws a frame or two apart into the multiplex they are. */
    function joinThrows(events: JmlEvent[]) {
      for (let i = 0; i < events.length; i++) {
        const a = events[i]
        if (a.transitions[0]?.type !== 'throw') continue
        for (let j = events.length - 1; j > i; j--) {
          const b = events[j]
          if (b.hand !== a.hand || b.transitions[0]?.type !== 'throw') continue
          if (b.t - a.t > 3.5 * secondsPerFrame) continue
          a.transitions.push(...b.transitions)
          events.splice(j, 1)
        }
      }
    }
  }
}

/** A permutation (pairs from -> to, 0-based) as Juggling Lab writes one: (1,2)(3), 1-based. */
function permCycles(pairs: readonly (readonly [number, number])[], size: number): string {
  const to = Array.from({ length: size }, (_, i) => i)
  for (const [from, dest] of pairs) to[from] = dest
  const seen = new Set<number>()
  let out = ''
  for (let s = 0; s < size; s++) {
    if (seen.has(s)) continue
    const cycle: number[] = []
    for (let p = s; !seen.has(p); p = to[p]) {
      seen.add(p)
      cycle.push(p + 1)
    }
    out += `(${cycle.join(',')})`
  }
  return out
}
