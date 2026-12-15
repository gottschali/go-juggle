import type { Vec3 } from './types'

/** A rotation as a unit quaternion, [x, y, z, w]. */
export type Quat = [number, number, number, number]

export const QUAT_IDENTITY: Quat = [0, 0, 0, 1]

// Small vector and quaternion helpers for the skeleton. Plain tuples, like
// the rest of animator-core, so nothing here needs three.js.

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2])
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const normalize = (a: Vec3, fallback: Vec3 = [0, 0, 1]): Vec3 => {
  const l = len(a)
  return l < 1e-9 ? fallback : scale(a, 1 / l)
}

export const qMul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
]

/** The inverse of a unit quaternion. */
export const qInv = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]]

/** Rotates `v` by the unit quaternion `q`. */
export function qRotate(q: Quat, v: Vec3): Vec3 {
  const u: Vec3 = [q[0], q[1], q[2]]
  const t = scale(cross(u, v), 2)
  return add(add(v, scale(t, q[3])), cross(u, t))
}

export function qAxisAngle(axis: Vec3, angle: number): Quat {
  const [x, y, z] = normalize(axis)
  const s = Math.sin(angle / 2)
  return [x * s, y * s, z * s, Math.cos(angle / 2)]
}

/** Rotation by Euler angles about x, then y, then z (all in the parent's frame), in radians. */
export const qEuler = (x: number, y: number, z: number): Quat =>
  qMul(qAxisAngle([0, 0, 1], z), qMul(qAxisAngle([0, 1, 0], y), qAxisAngle([1, 0, 0], x)))

/** The shortest rotation taking direction `a` to direction `b`. */
export function qFromTo(a: Vec3, b: Vec3): Quat {
  const u = normalize(a)
  const v = normalize(b)
  const d = dot(u, v)
  if (d < -0.999999) {
    const axis = normalize(cross(Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], u))
    return [axis[0], axis[1], axis[2], 0]
  }
  const c = cross(u, v)
  const n = Math.hypot(c[0], c[1], c[2], 1 + d)
  return [c[0] / n, c[1] / n, c[2] / n, (1 + d) / n]
}
