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

// A Juggling Lab GIF (the Library of Juggling's animations) read back into a
// movement for the animator's choreography editor.
//
// Juggling Lab draws on white: the props as discs of one colour, the
// juggler as black outlines, a head and a torso that never move and two
// arms, each two straight lines from a shoulder through the elbow to the
// hand. A held ball is drawn where the hand is, so the balls alone give the
// hands' way while they hold one, and a ball's flight (a steady fall, the
// same every frame) says when it was thrown and caught. Which hand holds it
// comes from the siteswap's beats and from which shoulder's arm reaches it.
// The catches, holds and throws become a JML pattern's events, which
// jmlToChoreo fits onto the siteswap's beats as it does a JML pattern.
//
// What a GIF cannot say: depth (it is drawn from the front), and the empty
// hand's way between a throw and the next catch (left to the animator).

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

/** Splits a blob of `k` overlapping balls into their centres (k-means on its pixels). */
function splitBlob(pix: number[], w: number, k: number): Px[] {
  const pts = pix.map((p): Px => [p % w, Math.floor(p / w)])
  const [cx, cy] = centroid(pix, w)
  // start spread along the blob's long axis
  let sxx = 0
  let sxy = 0
  let syy = 0
  for (const [x, y] of pts) {
    sxx += (x - cx) ** 2
    sxy += (x - cx) * (y - cy)
    syy += (y - cy) ** 2
  }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy)
  const spread = Math.sqrt((sxx + syy) / pts.length)
  let centres: Px[] = Array.from({ length: k }, (_, i) => {
    const u = k === 1 ? 0 : (i / (k - 1) - 0.5) * 2 * spread
    return [cx + u * Math.cos(angle), cy + u * Math.sin(angle)]
  })
  for (let round = 0; round < 10; round++) {
    const sums = centres.map(() => [0, 0, 0])
    for (const [x, y] of pts) {
      let best = 0
      let bd = Infinity
      centres.forEach(([qx, qy], i) => {
        const d = (x - qx) ** 2 + (y - qy) ** 2
        if (d < bd) [bd, best] = [d, i]
      })
      sums[best][0] += x
      sums[best][1] += y
      sums[best][2]++
    }
    centres = centres.map((c, i) =>
      sums[i][2] ? [sums[i][0] / sums[i][2], sums[i][1] / sums[i][2]] : c,
    )
  }
  return centres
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

/** The balls' centres in each frame. */
function findBalls(frames: GifFrame[]): { balls: Px[][]; count: number } {
  const blobs = frames.map((f) => {
    const mask = new Uint8Array(f.width * f.height)
    for (let p = 0; p < mask.length; p++) mask[p] = isProp(f.data, 4 * p) ? 1 : 0
    return components(mask, f.width, f.height).filter((c) => c.length >= 20)
  })
  const area = median(blobs.flat().map((b) => b.length))
  if (!Number.isFinite(area)) throw new Error('no balls in the GIF')
  const balls = blobs.map((bs, i) =>
    bs.flatMap((b) => {
      const k = Math.round(b.length / area)
      if (k < 1) return b.length >= 0.4 * area ? [centroid(b, frames[i].width)] : []
      return k === 1 ? [centroid(b, frames[i].width)] : splitBlob(b, frames[i].width, k)
    }),
  )
  const counts = new Map<number, number>()
  for (const b of balls) counts.set(b.length, (counts.get(b.length) ?? 0) + 1)
  const count = [...counts].sort((a, b) => b[1] - a[1])[0][0]
  return { balls, count }
}

/**
 * Each ball's centre frame by frame, over `length` frames from `start` (the
 * GIF repeating), following each ball from where it was going. A frame
 * missing a ball (two drawn as one) keeps it where it was heading.
 */
function follow(balls: Px[][], count: number, start: number, length: number): Px[][] {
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
  const { balls, count } = findBalls(frames)
  if (count === 0) throw new Error('no balls in the GIF')
  const N = frames.length
  // Several loops from a frame that shows every ball, a loop in the middle
  // read: enough that its flights and holds begin and end in what is followed.
  const start = balls.findIndex((b) => b.length === count)
  const loops = Math.max(3, Math.ceil(150 / N))
  const tracks = follow(balls, count, start, loops * N + 1)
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
  for (const half of halves) {
    try {
      const read = readFlights(tracks.map((t) => flightsOf(t, g, half)))
      if (!best || read.misfit < best.misfit - 1e-9) best = read
    } catch (err) {
      firstError ??= err
    }
  }
  if (!best) throw firstError
  const { misfit, ...read } = best
  void misfit
  return read

  function readFlights(flights: Flight[][]): GifImport & { misfit: number } {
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
    // hand from the arms; sync, the arms for each pair (else which is on the
    // juggler's right).
    const elbows = new Map<number, Px[]>()
    const reachOf = (c: Carry) => {
      const mid = Math.round((c.from + c.to) / 2)
      const i = (start + mid) % N
      if (!elbows.has(i)) elbows.set(i, elbowsOf(frames[i], fig))
      const p = tracks[c.track][mid]
      const e = elbows.get(i)!
      return (
        armReach(frames[i], e, fig.shoulders[0], p) - armReach(frames[i], e, fig.shoulders[1], p)
      )
    }
    const handOf = new Map<Carry, JmlHand>()
    const read = carries.filter((c) => c.to >= W0 && c.from < W0 + N)
    if (!fit.sync) {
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
    const jml: JmlPattern = {
      jugglers: 1,
      paths: count,
      symmetries: [{ type: 'delay', pperm: cycles, delay: N * secondsPerFrame }],
      events,
    }
    try {
      const c = jmlToChoreo(jml, pattern)
      return {
        doc: c.doc,
        tempo: c.tempo,
        dwellPct: Math.round(Math.min(100, Math.max(0, dwellBeatsToPct(c.dwell)))),
        offBeat: c.misfit > OFF_BEAT_MISFIT,
        balls: count,
        slowdown: Math.round((gifSeconds / secondsPerFrame) * 100) / 100,
        misfit: c.misfit,
      }
    } catch (err) {
      if (err instanceof JmlError)
        throw new Error(`The GIF doesn't fit ${pattern}: ${err.message}`, { cause: err })
      throw err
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
