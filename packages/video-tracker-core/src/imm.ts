import {
  add,
  identity,
  invert,
  mul,
  mulVec,
  symmetrize,
  transpose,
  zeros,
  type Mat,
  type Vec,
} from './linalg'

// The paper's state per ball: position, velocity and acceleration in the
// image plane, plus gravity as the camera sees it.
export const X = 0
export const Y = 1
export const VX = 2
export const VY = 3
export const AX = 4
export const AY = 5
export const A = 6
const N = 7

/** The two motion modes, in the order the mode probabilities are kept. */
export const AIR = 0
export const HAND = 1

export interface Gaussian {
  x: Vec
  P: Mat
}

/** One ball's filter: a Gaussian per mode and how likely each mode is. */
export interface Imm {
  modes: [Gaussian, Gaussian]
  mu: [number, number]
}

/** The filter projected to the next frame, before that frame's detection is known. */
export interface Predicted {
  modes: [Gaussian, Gaussian]
  /** Mode probabilities after the switching step. */
  c: [number, number]
}

export interface MotionNoise {
  /** White acceleration noise of the airborne mode, pixels/s^1.5. */
  airAccel: number
  /** White jerk noise of the in hand mode, pixels/s^2.5. */
  handJerk: number
  /** Random walk of the gravity state, pixels/s^2.5: lets it follow depth changes. */
  gravityWalk: number
  /** Mean sojourn in each mode, seconds. */
  airDwellSec: number
  handDwellSec: number
}

/**
 * Airborne: constant velocity across, gravity down. The acceleration states
 * are not free in this mode: x has none and y has exactly gravity (the
 * paper's F1).
 */
function airModel(dt: number, q: number, qa: number): { F: Mat; Q: Mat } {
  const F = zeros(N, N)
  F[X][X] = 1
  F[X][VX] = dt
  F[Y][Y] = 1
  F[Y][VY] = dt
  F[Y][A] = (dt * dt) / 2
  F[VX][VX] = 1
  F[VY][VY] = 1
  F[VY][A] = dt
  F[AY][A] = 1
  F[A][A] = 1
  const Q = zeros(N, N)
  const q2 = q * q
  for (const [p, v] of [
    [X, VX],
    [Y, VY],
  ]) {
    Q[p][p] = (q2 * dt ** 3) / 3
    Q[p][v] = Q[v][p] = (q2 * dt ** 2) / 2
    Q[v][v] = q2 * dt
  }
  Q[A][A] = qa * qa * dt
  return { F, Q }
}

/** In the hand: constant acceleration with white jerk, so anything goes (the paper's F2). */
function handModel(dt: number, q: number, qa: number): { F: Mat; Q: Mat } {
  const F = identity(N)
  const Q = zeros(N, N)
  const q2 = q * q
  for (const [p, v, a] of [
    [X, VX, AX],
    [Y, VY, AY],
  ]) {
    F[p][v] = dt
    F[p][a] = (dt * dt) / 2
    F[v][a] = dt
    Q[p][p] = (q2 * dt ** 5) / 20
    Q[p][v] = Q[v][p] = (q2 * dt ** 4) / 8
    Q[p][a] = Q[a][p] = (q2 * dt ** 3) / 6
    Q[v][v] = (q2 * dt ** 3) / 3
    Q[v][a] = Q[a][v] = (q2 * dt ** 2) / 2
    Q[a][a] = q2 * dt
  }
  Q[A][A] = qa * qa * dt
  return { F, Q }
}

/** The mixture of the two modes as one Gaussian's mean. */
export function mean(modes: [Gaussian, Gaussian], w: [number, number]): Vec {
  return modes[AIR].x.map((v, k) => w[AIR] * v + w[HAND] * modes[HAND].x[k])
}

function mix(modes: [Gaussian, Gaussian], w: [number, number]): Gaussian {
  const x = mean(modes, w)
  const P = zeros(N, N)
  for (const j of [AIR, HAND]) {
    const d = modes[j].x.map((v, k) => v - x[k])
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) P[r][c] += w[j] * (modes[j].P[r][c] + d[r] * d[c])
    }
  }
  return { x, P }
}

/**
 * The IMM's interaction and projection steps: mixes the two modes by how
 * likely each is to have switched, then moves each through its own model.
 *
 * The paper gives the switching matrix per frame; here it comes from mean
 * sojourn times, so that it means the same at any frame rate.
 */
export function predict(imm: Imm, dt: number, noise: MotionNoise): Predicted {
  const { leaveAir, leaveHand, models } = stepModels(dt, noise)
  // into[i][j]: probability of being in mode i now and having been in j.
  const into = [
    [(1 - leaveAir) * imm.mu[AIR], leaveHand * imm.mu[HAND]],
    [leaveAir * imm.mu[AIR], (1 - leaveHand) * imm.mu[HAND]],
  ]
  const c: [number, number] = [into[AIR][AIR] + into[AIR][HAND], into[HAND][AIR] + into[HAND][HAND]]
  const modes = [AIR, HAND].map((i) => {
    const w: [number, number] =
      c[i] > 1e-12 ? [into[i][AIR] / c[i], into[i][HAND] / c[i]] : [imm.mu[AIR], imm.mu[HAND]]
    const mixed = mix(imm.modes, w)
    const { F, Ft, Q } = models[i]
    return {
      x: mulVec(F, mixed.x),
      P: add(mul(mul(F, mixed.P), Ft), Q),
    }
  }) as [Gaussian, Gaussian]
  return { modes, c }
}

interface StepModels {
  leaveAir: number
  leaveHand: number
  models: { F: Mat; Ft: Mat; Q: Mat }[]
}

// The models depend only on the time step and the noise settings, and a
// video has one or two different time steps: they are built once each.
let cachedFor: MotionNoise | undefined
let cache = new Map<number, StepModels>()

function stepModels(dt: number, noise: MotionNoise): StepModels {
  if (cachedFor !== noise) {
    cachedFor = noise
    cache = new Map()
  }
  const key = Math.round(dt * 1e6)
  let found = cache.get(key)
  if (!found) {
    const models = [
      airModel(dt, noise.airAccel, noise.gravityWalk),
      handModel(dt, noise.handJerk, noise.gravityWalk),
    ].map(({ F, Q }) => ({ F, Ft: transpose(F), Q }))
    found = {
      leaveAir: 1 - Math.exp(-dt / noise.airDwellSec),
      leaveHand: 1 - Math.exp(-dt / noise.handDwellSec),
      models,
    }
    if (cache.size > 64) cache.clear()
    cache.set(key, found)
  }
  return found
}

/**
 * How well a detection fits one mode's prediction: the log-likelihood of
 * its position and its squared Mahalanobis distance.
 */
export function positionFit(
  g: Gaussian,
  z: { x: number; y: number },
  measVar: number,
): { logLik: number; d2: number } {
  const sxx = g.P[X][X] + measVar
  const syy = g.P[Y][Y] + measVar
  const sxy = g.P[X][Y]
  const det = sxx * syy - sxy * sxy
  const dx = z.x - g.x[X]
  const dy = z.y - g.x[Y]
  const d2 = (syy * dx * dx - 2 * sxy * dx * dy + sxx * dy * dy) / det
  return { logLik: -0.5 * (d2 + Math.log(det)) - Math.log(2 * Math.PI), d2 }
}

/** Kalman update of a Gaussian with direct observations of some of its states. */
function observe(g: Gaussian, idx: number[], z: Vec, variances: Vec): Gaussian {
  const S = idx.map((r, i) => idx.map((c, j) => g.P[r][c] + (i === j ? variances[i] : 0)))
  const { inv } = invert(S)
  const PHt = g.P.map((row) => idx.map((c) => row[c]))
  const K = mul(PHt, inv)
  const innovation = idx.map((r, i) => z[i] - g.x[r])
  const x = g.x.map((v, r) => v + K[r].reduce((sum, k, i) => sum + k * innovation[i], 0))
  const P = g.P.map((row, r) =>
    row.map((v, c) => v - K[r].reduce((sum, k, i) => sum + k * PHt[c][i], 0)),
  )
  return { x, P: symmetrize(P) }
}

/**
 * The IMM's update step. With a detection, each mode is corrected by it and
 * by the gravity observation when there is one, and the mode probabilities by how well each
 * mode predicted the position. Without one (the ball is hidden) the
 * prediction stands.
 *
 * The paper also weighs the modes by the gravity observation. Its noise
 * differs per mode by design, which would favour the airborne mode whatever
 * the ball does, so only the position decides here.
 */
export function update(
  pred: Predicted,
  z: { x: number; y: number } | undefined,
  gravityObs: number | undefined,
  measVar: number,
  gravityObsVar: [number, number],
): Imm {
  if (!z) return { modes: pred.modes, mu: pred.c }
  const logW = pred.modes.map(
    (g, i) => positionFit(g, z, measVar).logLik + Math.log(Math.max(pred.c[i], 1e-300)),
  )
  const top = Math.max(...logW)
  const w = logW.map((l) => Math.exp(l - top))
  const total = w[AIR] + w[HAND]
  const modes = pred.modes.map((g, i) =>
    gravityObs === undefined
      ? observe(g, [X, Y], [z.x, z.y], [measVar, measVar])
      : observe(g, [X, Y, A], [z.x, z.y, gravityObs], [measVar, measVar, gravityObsVar[i]]),
  ) as [Gaussian, Gaussian]
  return { modes, mu: [w[AIR] / total, w[HAND] / total] }
}
