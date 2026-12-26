import { smooth } from './pose'
import { BODY, IK_MARGIN_CM, reachingShoulder, type Body } from './body'
import type { Vec3 } from './types'
import {
  QUAT_IDENTITY,
  type Quat,
  add,
  cross,
  dot,
  len,
  normalize,
  qAxisAngle,
  qFromTo,
  qInv,
  qMul,
  qRotate,
  scale,
  sub,
} from './vec'

// The juggler as a skeleton: a tree of joints, each with a rest offset from
// its parent and a rotation. Poses come from forward kinematics for the
// spine, neck, head, collarbones, wrists and toes, whose rotations the
// caller sets, and from inverse kinematics for the limbs, whose ends (the
// palms, and the ankles for a foot juggler) the caller places. A renderer
// reads every joint's world position and rotation back from the pose.
//
// The frame is the body's (body.ts): x lateral with side 0 on +x, y forward
// (toward the audience), z up. Rest pose: standing, arms hanging with the
// forearms level and forward (the hands' home), feet flat and pointing +y.

export type Side = 0 | 1

type SideJointKind =
  | 'clavicle'
  | 'shoulder'
  | 'elbow'
  | 'wrist'
  | 'palm'
  | 'hip'
  | 'knee'
  | 'ankle'
  | 'toe'
type CentralJoint = 'pelvis' | 'spine' | 'chest' | 'neck' | 'head'

/** `shoulder0` is the shoulder of hand 0 (on +x), `knee1` the knee of side 1, and so on. */
export type JointName = CentralJoint | `${SideJointKind}${Side}`

export const side = (kind: SideJointKind, s: Side): JointName => `${kind}${s}`

/** Parents before children, so one pass over it places every joint. */
export const JOINTS: JointName[] = [
  'pelvis',
  'spine',
  'chest',
  'neck',
  'head',
  ...([0, 1] as const).flatMap((s): JointName[] => [
    side('clavicle', s),
    side('shoulder', s),
    side('elbow', s),
    side('wrist', s),
    side('palm', s),
    side('hip', s),
    side('knee', s),
    side('ankle', s),
    side('toe', s),
  ]),
]

export const PARENT: Record<JointName, JointName | null> = Object.fromEntries(
  JOINTS.map((j) => {
    const kind = j.replace(/[01]$/, '') as SideJointKind | CentralJoint
    const s = j.slice(-1) as '0' | '1'
    const up: Partial<Record<SideJointKind | CentralJoint, JointName>> = {
      spine: 'pelvis',
      chest: 'spine',
      neck: 'chest',
      head: 'neck',
      clavicle: 'chest',
      shoulder: `clavicle${s}` as JointName,
      elbow: `shoulder${s}` as JointName,
      wrist: `elbow${s}` as JointName,
      palm: `wrist${s}` as JointName,
      hip: 'pelvis',
      knee: `hip${s}` as JointName,
      ankle: `knee${s}` as JointName,
      toe: `ankle${s}` as JointName,
    }
    return [j, up[kind] ?? null]
  }),
) as Record<JointName, JointName | null>

/** The bones, as joint pairs: what a renderer draws a segment between. */
export const BONES: [JointName, JointName][] = JOINTS.flatMap((j) => {
  const p = PARENT[j]
  return p ? [[p, j] as [JointName, JointName]] : []
})

/** Joints whose rotation the caller sets; the rest follow from the limb targets. */
export type PosableJoint = CentralJoint | `clavicle${Side}` | `wrist${Side}` | `toe${Side}`

/**
 * Rotations of the posable joints, each relative to its parent: a spine bend
 * or twist, a nod or head turn, a shrug, a hand flexed at the wrist, a toe
 * curled. Missing joints keep their rest rotation (identity). The pelvis
 * rotation turns the whole body; its position is `PoseInput.root`.
 */
export type PoseRotations = Partial<Record<PosableJoint, Quat>>

/** Where an ankle goes, and how the foot is turned there: a kick, a toe-up catch. */
export interface FootTarget {
  /** The ankle joint, in world coordinates. */
  pos: Vec3
  /** The foot's rotation in world coordinates; flat and pointing +y if missing. */
  rot?: Quat
}

export interface PoseInput {
  /** Where each palm (the middle of the hand, where a held prop sits) goes. */
  hands: [Vec3, Vec3]
  /** Where each ankle goes; a missing foot stays planted where it stands. */
  feet?: [FootTarget | undefined, FootTarget | undefined]
  /** How far the whole body is moved from its rest place, for walking or a crouch. */
  root?: Vec3
  rotations?: PoseRotations
  /**
   * How far each forearm is twisted about its own axis, in radians, from the
   * neutral roll (palm toward the body's midline): what turns a palm up or
   * down, as in a penguin catch. Positive is the right-hand rule along the
   * way from elbow to hand. The wrist bend in `rotations` is expressed in the
   * twisted frame. A hand left out takes `palmUpRoll`: the palm faces up
   * (tipped a little inward), wherever the forearm points, so a ball rests on
   * it. Pass 0 for the neutral roll.
   */
  forearmRoll?: [number, number]
  /**
   * Extra twist of each forearm, in radians, on top of its roll (the palm-up
   * default when `forearmRoll` leaves it out): how a claw or penguin catch
   * turns the hand over. Positive is the right-hand rule along the forearm.
   */
  forearmTwist?: [number, number]
  /**
   * How far each arm is over the other (up to 1) or under it (down to -1)
   * where they cross (a segment's `arm`): an arm over raises its elbow, one
   * under keeps it tucked down, so the forearms pass one above the other.
   */
  armLift?: [number, number]
  /** How each hand holds its prop, where that is not the body's own way (a ball on the palm). */
  holds?: [HandHold | undefined, HandHold | undefined]
}

/** Where a held prop sits on a hand, and the handle the wrist turns to. */
export interface HandHold {
  /**
   * The prop's place from the wrist, in the hand's frame: off the palm,
   * along the hand, toward the thumb (Body's palmDepth, palm and palmSide).
   */
  at: Vec3
  /**
   * A handle the hand closes round: the way it points (world), and how far
   * the wrist turns to it, 0 to 1, in place of its bend in `rotations`.
   */
  handle?: { dir: Vec3; weight: number }
}

export interface JointState {
  /** World position of the joint. */
  pos: Vec3
  /**
   * World rotation of the bone that starts at this joint (the upper arm for
   * `shoulder`, the forearm for `elbow`). A limb bone's roll about its own
   * axis is the shortest-arc one; only its direction is solved.
   */
  rot: Quat
}
export type Pose = Record<JointName, JointState>

/** Each joint's rest position relative to its parent (the pelvis's is its world rest position). */
export function restOffsets(body: Body = BODY): Record<JointName, Vec3> {
  const trunk = body.shoulderZ - body.hipZ
  const neck = body.chinZ - body.shoulderZ
  const sx = body.shoulderWidth / 2
  const hx = body.hips[0][0]
  const off: Partial<Record<JointName, Vec3>> = {
    pelvis: [0, body.planeY, body.hipZ],
    spine: [0, 0, 0.45 * trunk],
    chest: [0, 0, 0.55 * trunk],
    neck: [0, 0, 0],
    // The head turns and nods about a point a third of the way up from the chin.
    head: [0, 0, neck + 0.3 * (body.topZ - body.chinZ)],
  }
  for (const s of [0, 1] as const) {
    const m = s === 0 ? 1 : -1
    off[side('clavicle', s)] = [m * 0.25 * sx, 0, 0]
    off[side('shoulder', s)] = [m * 0.75 * sx, 0, 0]
    off[side('elbow', s)] = [0, 0, -body.upperArm]
    off[side('wrist', s)] = [0, body.forearmBone, 0]
    off[side('palm', s)] = [0, body.palm, 0]
    off[side('hip', s)] = [m * hx, 0, 0]
    off[side('knee', s)] = [0, 0, -body.thigh]
    off[side('ankle', s)] = [0, 0, -body.shank]
    // The ankle sits over the back third of the foot; the toe joint is at the ball of the foot.
    off[side('toe', s)] = [0, 0.4 * body.footLength, -body.ankleZ]
  }
  return off as Record<JointName, Vec3>
}

/** Where the foot ends: the ball of the foot (`toe`) is 0.4 of the foot long, the tip a further 0.267. */
export const toeTipOffset = (body: Body = BODY): Vec3 => [0, (0.2 / 0.75) * body.footLength, 0]

/**
 * Two-bone inverse kinematics: a joint (elbow, knee) between a root S and a
 * target T, bones `a` and `b` long, bent toward `hint`. A target out of
 * reach is pulled in to `margin` short of it (an arm's elbow never locks
 * straight; a standing leg may).
 * Returns the middle joint and the (possibly pulled-in) end.
 */
export function solveTwoBone(
  S: Vec3,
  T0: Vec3,
  a: number,
  b: number,
  hint: Vec3,
  margin = IK_MARGIN_CM,
): [mid: Vec3, end: Vec3] {
  let T = T0
  let d = sub(T, S)
  let L = len(d)
  const Lmax = a + b - margin
  if (L > Lmax) {
    T = add(S, scale(d, Lmax / L))
    d = sub(T, S)
    L = Lmax
  }
  const n = scale(d, 1 / Math.max(L, 1e-9))
  const cos = Math.min(1, Math.max(-1, (a * a + L * L - b * b) / (2 * a * Math.max(L, 1e-9))))
  const r = a * cos
  const h = a * Math.sqrt(Math.max(0, 1 - cos * cos))
  const hn = hint[0] * n[0] + hint[1] * n[1] + hint[2] * n[2]
  const u = normalize(sub(hint, scale(n, hn)), [0, 0, -1])
  return [add(add(S, scale(n, r)), scale(u, h)), T]
}

// Pole vector (elbow direction) of an arm, in the chest's frame and relative
// to the shoulder. Anchored at a point beside the hips/lower ribs rather
// than a hand-tuned direction, so the elbow tucks down near the core as a
// consequence of the geometry; for extreme reaches the anchor blends toward
// a point lower and further out, so high or wide patterns move the elbow
// out a little but keep it hanging rather than lifted to the side (the
// review: elbows down, not out, in Chops and Fake Columns). The core anchor sits just outside the
// hip, not on the midline: directly below the shoulder it would project to a
// nearly pure-backward pole vector that buries the elbow in the torso.
const HINT_CORE: Vec3 = [5, -4, -46]
const HINT_EXTREME: Vec3 = [12, -4, -32]
const HINT_RAMP = { start: 18, end: 50 } // cm of hand excursion from rest

/** The elbow's pole vector for hand `hand`, given the target relative to the shoulder, in the chest frame. */
export function elbowHint(hand: Side, rel: Vec3, body: Body = BODY): Vec3 {
  const sx = hand === 0 ? 1 : -1
  const home = sub(body.handHome[0], body.shoulders[0])
  const dist = len(sub(rel, [sx * home[0], home[1], home[2]]))
  const t = Math.min(1, Math.max(0, (dist - HINT_RAMP.start) / (HINT_RAMP.end - HINT_RAMP.start)))
  return [
    sx * (HINT_CORE[0] + (HINT_EXTREME[0] - HINT_CORE[0]) * t),
    HINT_CORE[1] + (HINT_EXTREME[1] - HINT_CORE[1]) * t,
    HINT_CORE[2] + (HINT_EXTREME[2] - HINT_CORE[2]) * t,
  ]
}

/** How far, in the elbow's pole vector, an arm all the way over the other raises the elbow (cm); one under lowers it as far. */
const ELBOW_OVER_CM = 20

/** How far, in the elbow's pole vector, a fully turned forearm pushes the elbow outward (cm). */
const ELBOW_OUT_CM = 25
/** The forearm twist (radians) at which it does: a penguin catch's 270 degrees. */
const ELBOW_OUT_TWIST = 1.5 * Math.PI

const DOWN: Vec3 = [0, 0, -1]
const UP: Vec3 = [0, 0, 1]

/** How far the palm is tipped from straight up toward the midline, which cups a held prop. */
export const PALM_TILT = 0.35

/**
 * The forearm roll that turns the palm of hand `s` to face up (tipped
 * PALM_TILT toward the midline), for a forearm pointing along `fore` whose
 * neutral roll is the one `aim` gives (palm toward the midline). A forearm
 * pointing nearly straight up has no sideways palm to speak of, so the roll
 * fades to neutral there instead of flipping.
 */
export function palmUpRoll(s: Side, fore: Vec3, aim: Quat): number {
  const inward: Vec3 = [s === 0 ? -1 : 1, 0, 0]
  const want = add(scale(UP, Math.cos(PALM_TILT)), scale(inward, Math.sin(PALM_TILT)))
  const w = sub(want, scale(fore, dot(want, fore)))
  const wl = len(w)
  if (wl < 1e-6) return 0
  const n = qRotate(aim, inward) // the neutral palm normal, perpendicular to `fore`
  const a = scale(w, 1 / wl)
  const angle = Math.atan2(dot(fore, cross(n, a)), dot(n, a))
  return angle * Math.min(1, wl / 0.35)
}
const FORWARD: Vec3 = [0, 1, 0]

/**
 * How far off the line of the fingers, toward the thumb, a handle lies in a
 * closed hand (radians): diagonally across the palm.
 */
export const HANDLE_ANGLE = 0.9
/** How far (radians) a wrist bends to the palm or back, and to either side. */
const WRIST_FLEX = 1
const WRIST_SIDE = 0.65

/**
 * The bend of hand `s`'s wrist that lays a handle pointing along `dir`
 * (world) diagonally across the palm, as far as a wrist goes: to the side
 * for its angle to the fingers, to the palm or back for its tilt. `fore` is
 * the forearm's rotation.
 */
export function wristToHandle(s: Side, fore: Quat, dir: Vec3, weight = 1): Quat {
  const m = s === 0 ? 1 : -1
  const [x, y, z] = normalize(qRotate(qInv(fore), dir), FORWARD)
  const clamp = (v: number, max: number) => Math.min(max, Math.max(-max, v))
  const aside = clamp(Math.asin(clamp(z, 1)) - HANDLE_ANGLE, WRIST_SIDE)
  // A handle across or behind the hand has no tilt to follow: the bend fades
  // out toward there rather than flip from one side to the other.
  const flex = clamp(Math.atan2(-m * x, y), WRIST_FLEX) * smooth(-0.2, 0.4, y)
  return qMul(qAxisAngle([0, 0, 1], m * flex * weight), qAxisAngle([1, 0, 0], aside * weight))
}

/** The pose that puts the palms and feet where `input` says, with the posable joints rotated as given. */
export function solvePose(input: PoseInput, body: Body = BODY): Pose {
  const off = restOffsets(body)
  const rotations = input.rotations ?? {}
  const root = input.root ?? [0, 0, 0]
  const pose = {} as Pose

  // Forward kinematics for every joint; the limbs are redone below.
  for (const j of JOINTS) {
    const local = (rotations as Partial<Record<JointName, Quat>>)[j] ?? QUAT_IDENTITY
    const parent = PARENT[j]
    pose[j] = parent
      ? {
          pos: add(pose[parent].pos, qRotate(pose[parent].rot, off[j])),
          rot: qMul(pose[parent].rot, local),
        }
      : { pos: add(off[j], root), rot: local }
  }

  for (const s of [0, 1] as const) {
    // Arm. The shoulder slides toward a target beyond the arm (reachingShoulder).
    const chestRot = pose.chest.rot
    const rest = pose[side('shoulder', s)].pos
    const target = input.hands[s]
    const S = reachingShoulder(rest, target, body)
    const rel = qRotate(qInv(chestRot), sub(target, rest))
    // A forearm turned far over (a penguin catch) takes the elbow out to the side.
    const turned = Math.min(1, Math.abs(input.forearmTwist?.[s] ?? 0) / ELBOW_OUT_TWIST)
    const hintLocal = elbowHint(s, rel, body)
    hintLocal[0] += (s === 0 ? 1 : -1) * ELBOW_OUT_CM * turned
    hintLocal[2] += ELBOW_OVER_CM * (input.armLift?.[s] ?? 0)
    const hint = qRotate(chestRot, hintLocal)
    // The hand is rigid on the wrist: the palm point is the wrist plus an
    // offset along the hand and off its palm. Where the wrist goes depends on
    // how the forearm points (its roll turns the offset), which depends on
    // where the wrist goes; a few rounds settle it.
    const bend = (rotations as Partial<Record<JointName, Quat>>)[side('wrist', s)] ?? QUAT_IDENTITY
    const hold = input.holds?.[s]
    const [depth, along, aside] = hold?.at ?? [body.palmDepth, body.palm, body.palmSide]
    const palmLocal: Vec3 = [(s === 0 ? -1 : 1) * depth, along, aside]
    const settle = (goal: Vec3) => {
      const [E, Wc] = solveTwoBone(S, goal, body.upperArm, body.forearmBone, hint)
      const fore = normalize(sub(Wc, E), FORWARD)
      const aim = qFromTo(FORWARD, fore)
      const roll =
        (input.forearmRoll?.[s] ?? palmUpRoll(s, fore, aim)) + (input.forearmTwist?.[s] ?? 0)
      const foreRot = qMul(qAxisAngle(fore, roll), aim)
      const { dir, weight } = hold?.handle ?? { dir: FORWARD, weight: 0 }
      const wrist = weight > 0 ? wristToHandle(s, foreRot, dir, weight) : bend
      return { E, Wc, foreRot, wristRot: qMul(foreRot, wrist) }
    }
    let arm = settle(sub(target, scale(normalize(sub(target, S), FORWARD), along)))
    for (let round = 1; round < 8; round++)
      arm = settle(sub(target, qRotate(arm.wristRot, palmLocal)))
    const { E, Wc, foreRot, wristRot } = arm
    const wrist = Wc
    pose[side('shoulder', s)] = { pos: S, rot: qFromTo(DOWN, sub(E, S)) }
    pose[side('elbow', s)] = { pos: E, rot: foreRot }
    pose[side('wrist', s)] = { pos: wrist, rot: wristRot }
    pose[side('palm', s)] = { pos: add(wrist, qRotate(wristRot, palmLocal)), rot: wristRot }

    // Leg. A foot without a target stays planted under its hip.
    const hip = pose[side('hip', s)].pos
    const planted: Vec3 = [hip[0], hip[1], body.ankleZ]
    const foot = input.feet?.[s]
    const ankleTarget = foot?.pos ?? planted
    const kneeHint = qRotate(pose.pelvis.rot, [s === 0 ? 0.3 : -0.3, 1, 0])
    const [K, A] = solveTwoBone(hip, ankleTarget, body.thigh, body.shank, kneeHint, 1e-6)
    const footRot = foot?.rot ?? QUAT_IDENTITY
    pose[side('hip', s)] = { pos: hip, rot: qFromTo(DOWN, sub(K, hip)) }
    pose[side('knee', s)] = { pos: K, rot: qFromTo(DOWN, sub(A, K)) }
    pose[side('ankle', s)] = { pos: A, rot: footRot }
    const toeRot = (rotations as Partial<Record<JointName, Quat>>)[side('toe', s)] ?? QUAT_IDENTITY
    pose[side('toe', s)] = {
      pos: add(A, qRotate(footRot, off[side('toe', s)])),
      rot: qMul(footRot, toeRot),
    }
  }
  return pose
}
