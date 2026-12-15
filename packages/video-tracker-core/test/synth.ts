import {
  buildSim,
  G as G_CM,
  lcm,
  sampleTrack,
  specFromChoreo,
  type ChoreoFn,
  type SimInput,
  type SimThrow,
} from '@gojuggle/animator-core'
import type { DetectionFrame, PoseFrame } from '../src'

// Synthetic clips with known answers: the animator's simulation of a
// pattern, seen by a camera straight on and degraded the way a detector
// degrades it (noise, balls hidden in the hand, missed and false
// detections). The paper has no dataset; this stands in for one.

export interface SynthOptions {
  /**
   * Throw heights of an async siteswap, one period. A 0 is an empty beat. A
   * 1 or a 2 is no flight: the ball stays hidden in the hand, held or
   * passed across, as on a video. A 1 needs a dwell under a beat.
   */
  heights: number[]
  /** Beats (throws) per second. */
  tempo?: number
  dwellBeats?: number
  fps?: number
  seconds?: number
  /** Camera scale, pixels per centimetre. */
  pxPerCm?: number
  /** Standard deviation of the detection noise, pixels. */
  noisePx?: number
  /** Probability that a ball in a hand is hidden in a given frame. */
  occlusion?: number
  /** Probability that a ball in the air is missed in a given frame. */
  dropout?: number
  /** Mean number of false detections per frame. */
  falsePositives?: number
  seed?: number
}

export interface TruthThrow {
  prop: number
  /** Seconds, on the clip's clock. */
  tThrow: number
  tCatch: number
  /** The siteswap value. */
  height: number
  /** Top of the arc, pixels. */
  apexY: number
}

export interface SynthClip {
  frames: DetectionFrame[]
  /** Where the hands are, as pose estimation would report them. */
  pose: PoseFrame[]
  balls: number
  gravityPx: number
  /** The flights, each with the siteswap value of its throw. */
  throws: TruthThrow[]
  /** The 1s and 2s, which are no flights. */
  unseen: { prop: number; tThrow: number; height: number }[]
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** One full period of an async siteswap as the animator wants it: every throw with its prop. */
export function simInput(heights: number[]): SimInput {
  const period = heights.length
  const maxHeight = Math.max(...heights)
  const horizon = 60 * lcm(period, 2) * maxHeight
  const propAt: number[] = []
  const landing = new Map<number, number>()
  let props = 0
  for (let beat = 0; beat < horizon; beat++) {
    const height = heights[beat % period]
    // An empty beat: nothing lands on it and nothing is thrown.
    if (height === 0) {
      propAt[beat] = -1
      continue
    }
    const prop = landing.get(beat) ?? props++
    propAt[beat] = prop
    landing.set(beat + height, prop)
  }
  const warm = 2 * period * maxHeight
  const step = lcm(period, 2)
  let fullPeriod = step
  const repeats = (len: number) => {
    for (let b = warm; b < warm + 2 * len; b++) if (propAt[b] !== propAt[b + len]) return false
    return true
  }
  while (!repeats(fullPeriod)) fullPeriod += step
  const ids = new Map<number, number>()
  const throws: SimThrow[] = []
  for (let b = 0; b < fullPeriod; b++) {
    const beat = warm + b
    const height = heights[beat % period]
    const prop = propAt[beat]
    if (height === 0) continue
    if (!ids.has(prop)) ids.set(prop, ids.size)
    throws.push({
      beat: b,
      hand: b % 2,
      index: 0,
      height,
      to: (b + height) % 2,
      prop: ids.get(prop)!,
      orbit: 0,
      // Model a short flight so the detector fixture can hide it and retain
      // the true throw time. In normal playback a plain 2 stays in the hand.
      ...(height === 2 && { tossed: true }),
    })
  }
  return { period, fullPeriod, throws }
}

/** Throws from the inside, catches on the outside, hands at chest height. */
const cascade: ChoreoFn = (hand) => {
  const s = hand === 0 ? 1 : -1
  return {
    thr: [s * 10, 0, 100],
    cat: [s * 30, 0, 100],
    carryVia: [[s * 22, 0, 90]],
    emptyVia: [[s * 22, 0, 106]],
  }
}

export function synthClip(options: SynthOptions): SynthClip {
  const {
    heights,
    tempo = 5,
    dwellBeats = 1.2,
    fps = 60,
    seconds = 8,
    pxPerCm = 3.3,
    noisePx = 0.7,
    occlusion = 0,
    dropout = 0,
    falsePositives = 0,
    seed = 1,
  } = options
  const rand = mulberry32(seed)
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand())
  const input = simInput(heights)
  const { sim } = buildSim(input, {
    dwellBeats,
    spec: specFromChoreo(input, cascade, 2),
    tempo,
  })
  const beatDur = 1 / tempo
  const startBeat = sim.loop.start
  const width = 1080
  const height = 1920
  const project = (p: [number, number, number]) => ({
    x: width / 2 + pxPerCm * p[0],
    y: height - 200 - pxPerCm * p[2],
  })

  // Each flight's siteswap value: the beats to the same ball's next one.
  const heightOf = new Map<object, number>()
  for (const segs of sim.ballSegs) {
    const flights = segs.filter((s) => s.kind === 'flight')
    flights.forEach((seg, k) => {
      const next = flights[k + 1]
      heightOf.set(seg, next ? Math.round(next.t0 - seg.t0) : NaN)
    })
  }
  // Hide the synthetic low flights to model holds or passes out of sight in the hand.
  const low = (seg: object) => (heightOf.get(seg) ?? NaN) <= 2

  const frames: DetectionFrame[] = []
  const pose: PoseFrame[] = []
  const count = Math.floor(seconds * fps)
  for (let n = 0; n < count; n++) {
    const t = n / fps
    const tB = startBeat + t / beatDur
    const detections = []
    for (const segs of sim.ballSegs) {
      const seg = segs.findLast((s) => s.t0 <= tB) ?? segs[0]
      const hidden = seg.kind === 'carry' ? rand() < occlusion : low(seg) || rand() < dropout
      if (hidden) continue
      const p = project(sampleTrack(segs, tB, beatDur))
      detections.push({ x: p.x + noisePx * gauss(), y: p.y + noisePx * gauss() })
    }
    for (let k = rand() < falsePositives % 1 ? 1 : 0; k > 0; k--) {
      detections.push({ x: rand() * width, y: rand() * height })
    }
    // A detector reports the balls in no particular order.
    detections.sort(() => rand() - 0.5)
    frames.push({ t, detections })
    // The animator's hand 0 is the right hand, hand 1 the left.
    const hand = (h: number) => {
      const p = project(sampleTrack(sim.handSegs[h], tB, beatDur))
      return { x: p.x + 3 * gauss(), y: p.y + 3 * gauss() }
    }
    pose.push({ t, right: hand(0), left: hand(1) })
  }

  const end = startBeat + seconds / beatDur
  const throws: TruthThrow[] = []
  const unseen: SynthClip['unseen'] = []
  sim.ballSegs.forEach((segs, prop) => {
    for (const seg of segs) {
      if (seg.kind !== 'flight' || seg.t0 < startBeat || seg.t1 > end) continue
      const tThrow = (seg.t0 - startBeat) * beatDur
      if (low(seg)) {
        unseen.push({ prop, tThrow, height: heightOf.get(seg)! })
        continue
      }
      const T = (seg.t1 - seg.t0) * beatDur
      const vz = (seg.p1[2] - seg.p0[2]) / T + (G_CM * T) / 2
      const apexZ = seg.p0[2] + (vz * vz) / (2 * G_CM)
      throws.push({
        prop,
        tThrow,
        tCatch: (seg.t1 - startBeat) * beatDur,
        height: heightOf.get(seg)!,
        apexY: project([0, 0, apexZ]).y,
      })
    }
  })
  throws.sort((a, b) => a.tThrow - b.tThrow)
  unseen.sort((a, b) => a.tThrow - b.tThrow)
  return { frames, pose, balls: sim.balls.length, gravityPx: G_CM * pxPerCm, throws, unseen }
}
