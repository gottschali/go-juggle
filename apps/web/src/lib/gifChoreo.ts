import { dwellBeatsToPct, type EventChoreo } from '@gojuggle/animator-core'
import {
  JmlError,
  jmlToChoreo,
  siteswapSlots,
  type JmlEvent,
  type JmlHand,
  type JmlPattern,
  type JmlTransition,
} from '@gojuggle/jif-io'

// Recover hand motion from front-view Juggling Lab GIFs. A held disc marks
// the hand. Gravity identifies flights, and the shoulder outlines and
// siteswap identify the hand. Feed the resulting events to jmlToChoreo for
// beat alignment. The view gives no depth, and the animator supplies
// empty-hand paths.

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

/** Where an elbow may be in a frame: its dark pixels that move, a few hundred at most. */
function elbowsOf(f: GifFrame, fig: Figure): Px[] {
  const out: Px[] = []
  for (let p = 0; p < f.width * f.height; p++)
    if (!fig.still[p] && isDark(f.data, 4 * p)) out.push([p % f.width, Math.floor(p / f.width)])
  const stride = Math.max(1, Math.ceil(out.length / 300))
  return out.filter((_, i) => i % stride === 0)
}

/**
 * How well an arm from `shoulder` reaches `hand` in a frame: the best
 * share of dark pixels along shoulder - elbow - hand over the elbows the
 * frame may have, the stretch inside the ball left out.
 */
function armReach(f: GifFrame, elbows: Px[], shoulder: Px, hand: Px): number {
  const { width: w, height: h, data } = f
  const darkNear = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const nx = Math.round(x) + dx
        const ny = Math.round(y) + dy
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && isDark(data, 4 * (ny * w + nx))) return true
      }
    return false
  }
  const inProp = (x: number, y: number) => {
    const nx = Math.round(x)
    const ny = Math.round(y)
    return nx >= 0 && ny >= 0 && nx < w && ny < h && isProp(data, 4 * (ny * w + nx))
  }
  const along = (a: Px, b: Px) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])))
    let hit = 0
    let seen = 0
    for (let i = 0; i <= n; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / n
      const y = a[1] + ((b[1] - a[1]) * i) / n
      if (inProp(x, y)) continue
      seen++
      if (darkNear(x, y)) hit++
    }
    return seen ? hit / seen : 0
  }
  let best = 0
  for (const e of elbows) {
    if (Math.hypot(e[0] - shoulder[0], e[1] - shoulder[1]) < 10) continue
    if (Math.hypot(e[0] - hand[0], e[1] - hand[1]) < 10) continue
    const s = (along(shoulder, e) + along(e, hand)) / 2
    if (s > best) best = s
  }
  return best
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

interface Flight {
  /** Frames of the throw and the catch, the first and last on the flight. */
  from: number
  to: number
}

/**
 * The flights of a track: where a window of 2 * half + 1 frames fits a
 * parabola of gravity's curvature, `g`, extended to the frames it still
 * fits. A longer window tells a hold (which bends another way) from a flight
 * more surely, and misses the shortest flights (a shower's 1s).
 */
function flightsOf(track: Px[], g: number, half: number): Flight[] {
  const falling = track.map(
    (_, i) =>
      i >= half && i + half < track.length && fitParabola(track, i - half, i + half, g).off <= 1.5,
  )
  const out: Flight[] = []
  for (let i = 0; i < track.length; i++) {
    if (!falling[i]) continue
    let j = i
    while (j + 1 < track.length && falling[j + 1]) j++
    let from = i - half
    let to = j + half
    const fit = fitParabola(track, from, to, g)
    const on = (k: number) =>
      Math.hypot(fit.at(k)[0] - track[k][0], fit.at(k)[1] - track[k][1]) <= 2
    while (from - 1 >= 0 && on(from - 1)) from--
    while (to + 1 < track.length && on(to + 1)) to++
    // a flight broken where two balls were drawn as one is still one flight
    const prev = out[out.length - 1]
    if (prev && from - prev.to <= 3 && fitParabola(track, prev.from, to, g).off <= 3) prev.to = to
    else if (prev && from <= prev.to) prev.to = Math.max(prev.to, to)
    else out.push({ from, to })
    i = j
  }
  return out
}

// ── the beats and the hands ──

interface Carry {
  track: number
  /** Frames of its catch and its throw. */
  from: number
  to: number
}

/** The beat (frames) and the frame of beat 0 that the throws fit best, for this siteswap. */
function fitBeat(
  throwFrames: number[],
  loopFrames: number,
  pattern: string,
  secondsPerFrame: number,
) {
  const ss = siteswapSlots(pattern)
  let best: { beat: number; t0: number; cost: number; sync: boolean } | null = null
  // as jmlToChoreo fits them: up to 12 periods of the siteswap in a loop
  for (let k = 1; k <= 12; k++) {
    const beats = ss.beats * k
    if (beats % 2 === 1) continue
    const beat = loopFrames / beats
    const seconds = beat * secondsPerFrame
    if (seconds < 0.08 || seconds > 0.6) continue
    for (let s = 0; s < 50; s++) {
      const t0 = (s / 50) * beat
      let cost = 0
      for (const t of throwFrames) {
        const r = (t - t0) / beat
        cost += (r - Math.round(r)) ** 2
      }
      cost += 0.05 * (k - 1)
      if (!best || cost < best.cost) best = { beat, t0, cost, sync: ss.sync }
    }
  }
  if (!best) throw new Error(`no beat of ${pattern} fits the GIF's loop`)
  return best
}

/** The throws of one hand at one moment, as read. */
interface ThrowGroup {
  t: number
  hand: JmlHand
  count: number
  /** The longest of their flights, in beats. */
  flight: number
}

// What a throw and a beat that don't agree cost, against a throw a beat off (1).
const WRONG_HAND = 3
const MISSED = 4
const MISSED_HOLD = 0.3
const WRONG_COUNT = 1
const FLIGHT_OFF = 0.3

/**
 * The beats the throws are at, by their order: a juggler throws well off the
 * siteswap's even beats, but in its order and from its hands. Per group its
 * beat (or null, for one the siteswap doesn't have), and what the fit costs
 * per throw.
 */
function alignThrows(groups: ThrowGroup[], pattern: string, loop: number) {
  const ss = siteswapSlots(pattern)
  const slots = Array.from({ length: loop }, (_, beat) => beat).flatMap((beat) =>
    [0, 1].flatMap((h) => {
      if (ss.sync ? beat % 2 === 1 : beat % 2 !== h) return []
      const s = ss.slots[h][Math.floor(beat / 2) % ss.slots[h].length]
      return s.kind === 'empty' ? [] : [{ ...s, beat, h }]
    }),
  )
  const [G, S] = [groups.length, slots.length]
  let best = { cost: Infinity, beats: [] as (number | null)[] }
  for (const right of [0, 1])
    for (let r = 0; r < S; r++) {
      const at = (j: number) => slots[(r + j) % S].beat + (r + j >= S ? loop : 0)
      for (let shift = -1; shift <= 1; shift += 0.25) {
        const t0 = at(0) - groups[0].t + shift
        // cost[i][j]: the first i throws on the first j beats
        const cost = Array.from({ length: G + 1 }, () => new Array<number>(S + 1).fill(Infinity))
        const step = cost.map((row) => row.map(() => 0))
        cost[0][0] = 0
        for (let i = 0; i <= G; i++)
          for (let j = 0; j <= S; j++) {
            if (i > 0 && cost[i - 1][j] + MISSED < cost[i][j])
              [cost[i][j], step[i][j]] = [cost[i - 1][j] + MISSED, 1]
            if (j > 0) {
              const c =
                cost[i][j - 1] + (slots[(r + j - 1) % S].kind === 'hold' ? MISSED_HOLD : MISSED)
              if (c < cost[i][j]) [cost[i][j], step[i][j]] = [c, 2]
            }
            if (i > 0 && j > 0) {
              const g = groups[i - 1]
              const s = slots[(r + j - 1) % S]
              const c =
                cost[i - 1][j - 1] +
                (g.t + t0 - at(j - 1)) ** 2 +
                ((s.h === right) === (g.hand === 'right') ? 0 : WRONG_HAND) +
                (s.count === g.count ? 0 : WRONG_COUNT) +
                FLIGHT_OFF * (g.flight + 1 - s.height) ** 2
              if (c < cost[i][j]) [cost[i][j], step[i][j]] = [c, 3]
            }
          }
        if (cost[G][S] / G >= best.cost) continue
        const beats: (number | null)[] = groups.map(() => null)
        for (let [i, j] = [G, S]; i > 0 || j > 0;) {
          const k = step[i][j]
          if (k === 3) beats[i - 1] = at(j - 1)
          if (k !== 2) i--
          if (k !== 1) j--
        }
        best = { cost: cost[G][S] / G, beats }
      }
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
  // Read with a long window, which holds don't pass for, and a short one,
  // which finds the short flights; the reading that fits the siteswap's
  // beats better wins, the long window's on a tie.
  const halves = [...new Set([16 / g, 8 / g].map((r) => Math.max(2, Math.ceil(Math.sqrt(r)))))]
  let best: (GifImport & { misfit: number }) | null = null
  let firstError: unknown = null
  // by the beats first, and where the throws are well off them, by their order
  for (const byOrder of [false, true]) {
    if (byOrder && best && !best.offBeat) break
    for (const half of halves) {
      try {
        const read = readFlights(
          tracks.map((t) => flightsOf(t, g, half)),
          byOrder,
        )
        if (!best || read.misfit < best.misfit - 1e-9) best = read
      } catch (err) {
        firstError ??= err
      }
    }
  }
  if (!best) throw firstError
  const { misfit, ...read } = best
  void misfit
  return read

  function readFlights(flights: Flight[][], byOrder: boolean): GifImport & { misfit: number } {
    const carries: Carry[] = flights.flatMap((fs, track) =>
      fs.slice(1).map((f, i) => ({ track, from: fs[i].to, to: f.from })),
    )
    const W0 = Math.floor(loops / 2) * N // the read loop: frames W0 .. W0 + N of the tracks
    const inLoop = (frame: number) => frame >= W0 && frame < W0 + N
    const throwFrames = carries.filter((c) => inLoop(c.to)).map((c) => c.to - W0)
    if (throwFrames.length === 0) throw new Error('no throw found in the GIF')
    const fit = fitBeat(throwFrames, N, pattern, secondsPerFrame)
    const beatOf = (frame: number) => Math.round((frame - W0 - fit.t0) / fit.beat)

    // Which hand: async, the beat's parity, and which parity is the right
    // hand from the arms, or by order, each carry's from the arms: the surer
    // first, and with it the ones held at the same time, in that hand where
    // they are at one place and else in the other; sync, the arms for each
    // pair (else which is on the juggler's right).
    const elbows = new Map<number, Px[]>()
    const reachAt = (c: Carry, frame: number) => {
      const i = (start + frame) % N
      if (!elbows.has(i)) elbows.set(i, elbowsOf(frames[i], fig))
      const p = tracks[c.track][frame]
      const e = elbows.get(i)!
      return (
        armReach(frames[i], e, fig.shoulders[0], p) - armReach(frames[i], e, fig.shoulders[1], p)
      )
    }
    const reachOf = (c: Carry) =>
      [1 / 4, 1 / 2, 3 / 4]
        .map((u) => reachAt(c, Math.round(c.from + u * (c.to - c.from))))
        .reduce((a, b) => a + b, 0)
    const handOf = new Map<Carry, JmlHand>()
    const read = carries.filter((c) => c.to >= W0 && c.from < W0 + N)
    if (!fit.sync && !byOrder) {
      const vote = [0, 0]
      const side = [0, 0]
      for (const c of read.filter((c) => inLoop(c.to))) {
        const parity = ((beatOf(c.to) % 2) + 2) % 2
        vote[parity] += reachOf(c)
        side[parity] += fig.middleX - tracks[c.track][c.to][0]
      }
      const rightParity =
        Math.abs(vote[0] - vote[1]) > 0.05
          ? vote[0] > vote[1]
            ? 0
            : 1
          : side[0] >= side[1]
            ? 0
            : 1
      for (const c of read)
        handOf.set(c, ((beatOf(c.to) % 2) + 2) % 2 === rightParity ? 'right' : 'left')
    } else if (!fit.sync) {
      const apart = (a: Carry, b: Carry) => {
        const [from, to] = [Math.max(a.from, b.from), Math.min(a.to, b.to)]
        if (to - from < 2) return null
        const mid = Math.round((from + to) / 2)
        const [p, q] = [tracks[a.track][mid], tracks[b.track][mid]]
        return Math.hypot(p[0] - q[0], p[1] - q[1]) > diameter
      }
      const scored = read
        .map((c) => ({ c, v: reachOf(c) }))
        .sort((a, b) => Math.abs(b.v) - Math.abs(a.v))
      for (const { c, v } of scored) {
        if (handOf.has(c)) continue
        handOf.set(c, v >= 0 ? 'right' : 'left')
        const queue = [c]
        for (let a = queue.pop(); a; a = queue.pop())
          for (const b of read) {
            if (handOf.has(b)) continue
            const far = apart(a, b)
            if (far === null) continue
            handOf.set(b, far === (handOf.get(a) === 'right') ? 'left' : 'right')
            queue.push(b)
          }
      }
    } else {
      const byBeat = new Map<number, Carry[]>()
      for (const c of read) byBeat.set(beatOf(c.to), [...(byBeat.get(beatOf(c.to)) ?? []), c])
      for (const cs of byBeat.values()) {
        const scored = cs.map((c) => ({
          c,
          v: reachOf(c),
          x: fig.middleX - tracks[c.track][c.to][0],
        }))
        // the more right-reaching half is the right hand's
        scored.sort((a, b) => b.v - a.v || b.x - a.x)
        scored.forEach(({ c }, i) => handOf.set(c, i < scored.length / 2 ? 'right' : 'left'))
      }
    }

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
          e.transitions[0].type === type,
      )
      const tr: JmlTransition = { type, path: track + 1 }
      if (same) same.transitions.push(tr)
      else events.push({ ...toCm(tracks[track][frame]), t, juggler: 1, hand, transitions: [tr] })
    }
    for (const c of read) {
      const hand = handOf.get(c)!
      add(c.from, hand, c.track, 'catch')
      for (const u of [1 / 3, 2 / 3]) {
        const k = Math.round(c.from + u * (c.to - c.from))
        if (k > c.from && k < c.to) add(k, hand, c.track, 'holding')
      }
      add(c.to, hand, c.track, 'throw')
    }
    events.sort((a, b) => a.t - b.t)
    const off = fit.sync || !byOrder ? 0 : ontoBeats(events)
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
        misfit: Math.max(off, c.misfit),
      }
    } catch (err) {
      if (err instanceof JmlError)
        throw new Error(`The GIF doesn't fit ${pattern}: ${err.message}`, { cause: err })
      throw err
    }

    /**
     * Moves each hand's events in time so that its throws are on their beats
     * (alignThrows), the ones between with them. Returns what the fit costs.
     */
    function ontoBeats(events: JmlEvent[]): number {
      joinThrows(events)
      const period = siteswapSlots(pattern).beats
      let best: { cost: number; loop: number; at: (number | null)[] } | null = null
      for (let loop = period; loopSeconds / loop >= 0.15; loop += period) {
        if (loopSeconds / loop > 0.6) continue
        const { cost, beats } = alignThrows(groupsAt(loop), pattern, loop)
        if (!best || cost < best.cost) best = { cost, loop, at: beats }
      }
      if (!best) throw new Error(`no beat of ${pattern} fits the GIF's loop`)
      const { cost, loop, at: beats } = best
      const beat = loopSeconds / loop
      const groups = groupsAt(loop)
      // a throw the siteswap doesn't have is a hand moving as a ball falls
      const thrown = events.filter((e) => e.transitions[0].type === 'throw')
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
          e.t = (((moved % loop) + loop) % loop) * beat
        }
      }
      events.sort((a, b) => a.t - b.t)
      return cost

      function groupsAt(loop: number): ThrowGroup[] {
        const beat = loopSeconds / loop
        return events
          .filter((e) => e.transitions[0].type === 'throw')
          .map((e) => {
            const frame = W0 + Math.round(e.t / secondsPerFrame)
            const flight = Math.max(
              ...e.transitions.map((tr) => {
                const f = flights[tr.path - 1].find((f) => Math.abs(f.from - frame) <= 3)
                return f ? ((f.to - f.from) * secondsPerFrame) / beat : 0
              }),
            )
            return { t: e.t / beat, hand: e.hand, count: e.transitions.length, flight }
          })
      }
    }

    /** Joins a hand's throws a frame or two apart into the multiplex they are. */
    function joinThrows(events: JmlEvent[]) {
      for (let i = 0; i < events.length; i++) {
        const a = events[i]
        if (a.transitions[0].type !== 'throw') continue
        for (let j = events.length - 1; j > i; j--) {
          const b = events[j]
          if (b.hand !== a.hand || b.transitions[0].type !== 'throw') continue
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
