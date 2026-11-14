import { GravityObserver } from './gravity'
import { assign } from './hungarian'
import {
  A,
  AIR,
  AY,
  HAND,
  VX,
  VY,
  X,
  Y,
  mean,
  positionFit,
  predict,
  update,
  type Gaussian,
  type Imm,
  type MotionNoise,
  type Predicted,
} from './imm'
import { zeros } from './linalg'
import type { Detection, DetectionFrame, TrackerConfig, TrackSnapshot } from './types'

/** Earth's gravity, m/s^2: what turns the camera's gravity into a scale. */
export const G = 9.81

interface BallTrack {
  id: number
  imm: Imm
  hits: number
  misses: number
  confirmed: boolean
  lastSeen: { t: number; x: number; y: number; detection: Detection }
  /** Hidden for a while: held still where it was last seen, until it shows again. */
  parked: boolean
  gravity: GravityObserver
}

const clone = (g: Gaussian): Gaussian => ({ x: [...g.x], P: g.P.map((row) => [...row]) })

/** A cost no assignment may take: the detection is outside the ball's gate. */
const FORBIDDEN = 1e9

/**
 * Follows every ball through a stream of detections, one frame at a time
 * and causally, so the same code serves a live feed. Each ball has its own
 * two-mode IMM filter; detections are shared out between the balls by
 * global nearest neighbour (the assignment that is most likely overall).
 *
 * Beyond the paper, which fixes the number of balls up front and starts
 * them all in the first frame: tracks are born from detections no ball
 * claims, count once they have been seen a few times, and a ball hidden in
 * a hand waits there for its next throw.
 */
export class BallTracker {
  private tracks: BallTrack[] = []
  private nextId = 0
  private lastT: number | undefined
  private readonly pxPerMetre: number
  private readonly measVar: number
  private readonly noise: MotionNoise
  private readonly gravityObsVar: [number, number]

  private readonly config: TrackerConfig

  constructor(config: TrackerConfig) {
    this.config = config
    const scale = config.gravityPx / G
    this.pxPerMetre = scale
    this.measVar = Math.max(config.measSigmaM * scale, config.measSigmaPx) ** 2
    this.noise = {
      airAccel: config.airAccelNoise * scale,
      handJerk: config.handJerkNoise * scale,
      gravityWalk: 0.05 * config.gravityPx,
      airDwellSec: config.airDwellSec,
      handDwellSec: config.handDwellSec,
    }
    this.gravityObsVar = [
      (config.gravityObsAirFrac * config.gravityPx) ** 2,
      (config.gravityObsHandFrac * config.gravityPx) ** 2,
    ]
  }

  /** Takes the next frame's detections and returns where every ball is now. */
  step(frame: DetectionFrame): TrackSnapshot[] {
    const { t, detections } = frame
    const dt = this.lastT === undefined ? 0 : t - this.lastT
    if (this.lastT !== undefined && dt <= 0) throw new Error('frames must arrive in increasing t')
    this.lastT = t

    const predicted = this.tracks.map((track) =>
      track.parked
        ? { modes: track.imm.modes, c: track.imm.mu }
        : predict(track.imm, dt, this.noise),
    )
    const matched = this.associate(predicted, detections)

    const claimed = new Set<number>()
    this.tracks.forEach((track, i) => {
      const z = matched[i] >= 0 ? detections[matched[i]] : undefined
      if (z) claimed.add(matched[i])
      this.advance(track, predicted[i], z, t)
    })
    this.tracks = this.tracks.filter((track) =>
      track.confirmed
        ? t - track.lastSeen.t <= this.config.lostSec
        : track.misses <= this.config.tentativeMaxMisses,
    )

    const { maxBalls } = this.config
    detections.forEach((z, j) => {
      if (claimed.has(j)) return
      const confirmed = this.tracks.filter((track) => track.confirmed).length
      if (maxBalls !== undefined && confirmed >= maxBalls) return
      this.tracks.push(this.birth(z, t))
    })

    return this.tracks.map((track) => this.snapshot(track, t))
  }

  /** Which detection each ball gets: the paper's global nearest neighbour, gated. */
  private associate(predicted: Predicted[], detections: Detection[]): number[] {
    if (predicted.length === 0 || detections.length === 0) {
      return new Array<number>(predicted.length).fill(-1)
    }
    const cost = predicted.map((pred) =>
      detections.map((z) => {
        const fits = pred.modes.map((g) => positionFit(g, z, this.measVar))
        if (Math.min(fits[AIR].d2, fits[HAND].d2) > this.config.gate) return FORBIDDEN
        const likelihood =
          pred.c[AIR] * Math.exp(fits[AIR].logLik) + pred.c[HAND] * Math.exp(fits[HAND].logLik)
        return -Math.log(Math.max(likelihood, 1e-300))
      }),
    )
    return assign(cost).map((j, i) => (j >= 0 && cost[i][j] < FORBIDDEN ? j : -1))
  }

  private advance(track: BallTrack, pred: Predicted, z: Detection | undefined, t: number): void {
    const { gravityPx, gravityPriorFrac } = this.config
    track.gravity.push(t, z?.y)
    const gravityObs = track.gravity.estimate(gravityPx, gravityPriorFrac * gravityPx)
    track.imm = update(pred, z, gravityObs, this.measVar, this.gravityObsVar)
    if (z) {
      track.hits++
      track.misses = 0
      track.parked = false
      track.lastSeen = { t, x: z.x, y: z.y, detection: z }
      if (track.hits >= this.config.confirmHits) track.confirmed = true
      return
    }
    track.misses++
    if (!track.parked && t - track.lastSeen.t > this.config.coastSec) {
      // Unseen for too long to keep extrapolating: the ball is taken to be
      // in a hand that hides it, somewhere near where it went out of sight.
      const held = this.resting(
        track.lastSeen,
        track.imm.modes[AIR].x[A],
        track.imm.modes[AIR].P[A][A],
      )
      track.imm = { modes: [held, clone(held)], mu: [0.05, 0.95] }
      track.parked = true
    }
  }

  /** A ball at rest near a point, with the hand's reach as its uncertainty. */
  private resting(at: { x: number; y: number }, gravity: number, gravityVar: number): Gaussian {
    const s = this.pxPerMetre
    const x = [at.x, at.y, 0, 0, 0, 0, gravity]
    const P = zeros(7, 7)
    const reach = (this.config.handRadiusM * s) ** 2
    P[X][X] = P[Y][Y] = reach
    P[VX][VX] = P[VY][VY] = (3 * s) ** 2
    P[4][4] = P[AY][AY] = (30 * s) ** 2
    P[A][A] = gravityVar
    return { x, P }
  }

  private birth(z: Detection, t: number): BallTrack {
    const { gravityPx, gravityPriorFrac, accelWindowSec, accelSamples } = this.config
    const start = this.resting(z, gravityPx, (gravityPriorFrac * gravityPx) ** 2)
    start.P[X][X] = start.P[Y][Y] = this.measVar
    // A new ball may well be mid flight, so its speed is anyone's guess.
    start.P[VX][VX] = start.P[VY][VY] = (6 * this.pxPerMetre) ** 2
    const gravity = new GravityObserver(accelWindowSec, accelSamples)
    gravity.push(t, z.y)
    return {
      id: this.nextId++,
      imm: { modes: [start, clone(start)], mu: [0.5, 0.5] },
      hits: 1,
      misses: 0,
      confirmed: this.config.confirmHits <= 1,
      lastSeen: { t, x: z.x, y: z.y, detection: z },
      parked: false,
      gravity,
    }
  }

  private snapshot(track: BallTrack, t: number): TrackSnapshot {
    const x = mean(track.imm.modes, track.imm.mu)
    return {
      id: track.id,
      confirmed: track.confirmed,
      t,
      x: x[X],
      y: x[Y],
      vx: x[VX],
      vy: x[VY],
      gravityPx: x[A],
      pHand: track.imm.mu[HAND],
      detection: track.lastSeen.t === t ? track.lastSeen.detection : undefined,
    }
  }
}
