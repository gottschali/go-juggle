import type { Vec3 } from './types'
import { add, dot, len, normalize, scale, sub } from './vec'

// Scene coordinates are in cm: hand 0 on +x, audience on +y, z up, juggling
// plane at y = 0. At rest the upper arm hangs down and the forearm points
// forward. Scale the body around the fixed hand home so changes to body
// proportions preserve alignment with presets and JL_HAND_BASE.

/**
 * Body proportions as fractions of standing height, after Drillis & Contini
 * (1966) as tabled in Winter, Biomechanics and Motor Control of Human
 * Movement, fig. 4.1. Vertical segments stack from the floor: legs + trunk
 * + neck + head = 1.
 */
export interface BodyProportions {
  /** Floor to hip joint. */
  legs: number
  /** Hip joint to shoulder joint. */
  trunk: number
  /** Shoulder joint to chin. */
  neck: number
  /** Chin to the top of the head. */
  head: number
  /** Across the shoulders. */
  shoulderWidth: number
  /** Across the hips. */
  hipWidth: number
  /** Shoulder to elbow. */
  upperArm: number
  /** Elbow to wrist. */
  forearm: number
  /** Wrist to the middle of the palm, where a held prop sits. */
  palm: number
  /** Floor to ankle. */
  ankle: number
  /** Hip joint to knee; the shank is whatever of `legs - ankle` is left. */
  thigh: number
  /** Heel to toe. */
  footLength: number
  /**
   * How far a shoulder can travel toward a target out of the arm's reach:
   * the shoulder blade sliding forward plus a slight turn of the trunk, which
   * is how a juggler reaches across the body (Mills mess, crossed arms).
   * Not one of the tabled proportions; about the shoulder blade's range.
   */
  shoulderReach: number
}

export const HUMAN_PROPORTIONS: BodyProportions = {
  legs: 0.53,
  trunk: 0.288,
  neck: 0.052,
  head: 0.13,
  shoulderWidth: 0.259,
  hipWidth: 0.191,
  upperArm: 0.186,
  forearm: 0.146,
  // half of the hand's 0.108
  palm: 0.054,
  ankle: 0.039,
  thigh: 0.245,
  footLength: 0.152,
  shoulderReach: 0.07,
}

/** Height of the hands' home above the floor: where the presets centre their hand paths. */
export const HAND_HOME_Z = 100

export interface Body {
  /** Standing height. */
  height: number
  /** Shoulder joints, hand 0 then hand 1. */
  shoulders: [Vec3, Vec3]
  /** The hands' home positions (upper arm down, forearm level and forward). */
  handHome: [Vec3, Vec3]
  /** Hip joints. */
  hips: [Vec3, Vec3]
  /** Depth of the body's frontal plane (shoulders, hips): one forearm behind the juggling plane. */
  planeY: number
  hipZ: number
  shoulderZ: number
  chinZ: number
  topZ: number
  ankleZ: number
  /** Hip to knee. */
  thigh: number
  /** Knee to ankle. */
  shank: number
  /** Elbow to wrist. */
  forearmBone: number
  /** Wrist to the middle of the palm. */
  palm: number
  /**
   * How far a held prop's centre sits off the hand's axis, on the palm side:
   * the palm's own half-thickness plus the prop's radius. 0 puts it on the
   * axis (a hand drawn as a line); a drawn hand with a palm wants it lifted,
   * or the prop sinks into the palm.
   */
  palmDepth: number
  /** How far the held prop's centre is off the hand's middle line toward the thumb (negative: away from it). */
  palmSide: number
  upperArm: number
  /** Elbow to the middle of the palm: the forearm's reach. */
  forearm: number
  footLength: number
  shoulderWidth: number
  hipWidth: number
  shoulderReach: number
}

/** The body whose hands' home is at HAND_HOME_Z in the juggling plane, for the given proportions. */
export function bodyFor(p: BodyProportions = HUMAN_PROPORTIONS): Body {
  // shoulder height - upper arm = hand home height
  const height = HAND_HOME_Z / (p.legs + p.trunk - p.upperArm)
  const cm = (fraction: number) => fraction * height
  const upperArm = cm(p.upperArm)
  const forearm = cm(p.forearm + p.palm)
  const planeY = -forearm
  const hipZ = cm(p.legs)
  const shoulderZ = hipZ + cm(p.trunk)
  const chinZ = shoulderZ + cm(p.neck)
  const sx = cm(p.shoulderWidth) / 2
  const hx = cm(p.hipWidth) / 4 // hip joints sit about halfway out
  return {
    height,
    shoulders: [
      [sx, planeY, shoulderZ],
      [-sx, planeY, shoulderZ],
    ],
    handHome: [
      [sx, 0, shoulderZ - upperArm],
      [-sx, 0, shoulderZ - upperArm],
    ],
    hips: [
      [hx, planeY, hipZ],
      [-hx, planeY, hipZ],
    ],
    planeY,
    hipZ,
    shoulderZ,
    chinZ,
    topZ: chinZ + cm(p.head),
    ankleZ: cm(p.ankle),
    thigh: cm(p.thigh),
    shank: cm(p.legs - p.ankle - p.thigh),
    forearmBone: cm(p.forearm),
    palm: cm(p.palm),
    palmDepth: 0,
    palmSide: 0,
    upperArm,
    forearm,
    footLength: cm(p.footLength),
    shoulderWidth: cm(p.shoulderWidth),
    hipWidth: cm(p.hipWidth),
    shoulderReach: cm(p.shoulderReach),
  }
}

/** How much shorter than the full arm the IK solver keeps its reach, so the elbow never locks straight. */
export const IK_MARGIN_CM = 0.5

/** The farthest a hand can be from its resting shoulder joint: the arm plus the shoulder's own reach. */
export const reachOf = (body: Body) =>
  body.upperArm + body.forearm + body.shoulderReach - IK_MARGIN_CM

/** How far (cm) before the arm is straight its shoulder begins to go along, so it sets off gently. */
const REACH_EASE_CM = 4

/**
 * How much of the way down to a low target a shoulder goes along. A shoulder
 * blade slides forward and across, but hardly down: following a hand that
 * scoops low, the shoulders would twitch at every throw.
 */
const REACH_DOWN = 0.3

/**
 * Where the shoulder joint is while its hand is at `target`: at rest
 * (`shoulder`) while the arm is well bent, and as the arm runs out moved
 * until the target is up to shoulderReach closer. It goes forward and across
 * rather than down, so to a low target it goes a little further than that.
 */
export function reachingShoulder(shoulder: Vec3, target: Vec3, body: Body = BODY): Vec3 {
  const d = sub(target, shoulder)
  const dist = len(d)
  const over = dist - (body.upperArm + body.forearm - IK_MARGIN_CM)
  if (over <= -REACH_EASE_CM || dist === 0) return shoulder
  const eased = over < REACH_EASE_CM ? (over + REACH_EASE_CM) ** 2 / (4 * REACH_EASE_CM) : over
  const left = dist - Math.min(eased, body.shoulderReach)
  // along a way flatter than the target's, to where the target is `left` away
  const way = normalize([d[0], d[1], d[2] < 0 ? d[2] * REACH_DOWN : d[2]])
  const along = dot(d, way)
  const by = along - Math.sqrt(along * along - dist * dist + left * left)
  return add(shoulder, scale(way, by))
}

/** The figure the animator draws and checks reach against. */
export const BODY = bodyFor()
