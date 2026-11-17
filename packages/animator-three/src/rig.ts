import * as THREE from 'three'
import { BODY, IK_MARGIN_CM, type Vec3 } from '@gojuggle/animator-core'
import type { ScenePalette } from './types'

const UP_Y = new THREE.Vector3(0, 1, 0)

// Positions/orients a limb mesh between two points. Does NOT scale: arm
// capsules are pre-baked at their true nominal length (solveElbow keeps bone
// lengths exactly constant), so scaling here on top of that would double up
// -- stretching a capsule already sized ~33 units by a further ~33x factor.
export function setLimb(mesh: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  const dir = new THREE.Vector3().subVectors(b, a)
  const len = Math.max(dir.length(), 1e-4)
  mesh.position.copy(a).addScaledVector(dir, 0.5)
  mesh.quaternion.setFromUnitVectors(UP_Y, dir.multiplyScalar(1 / len))
}

// analytic two-bone IK: shoulder S → elbow → target T, elbow pushed toward `hint`
export function solveElbow(
  S: THREE.Vector3,
  T0: THREE.Vector3,
  a: number,
  b: number,
  hint: THREE.Vector3,
): [THREE.Vector3, THREE.Vector3] {
  let T = T0
  const d = new THREE.Vector3().subVectors(T, S)
  let L = d.length()
  const Lmax = a + b - IK_MARGIN_CM
  if (L > Lmax) {
    T = S.clone().addScaledVector(d, Lmax / L)
    d.subVectors(T, S)
    L = Lmax
  }
  const n = d.multiplyScalar(1 / L)
  const cos = Math.min(1, Math.max(-1, (a * a + L * L - b * b) / (2 * a * L)))
  const r = a * cos
  const h = a * Math.sqrt(Math.max(0, 1 - cos * cos))
  const u = hint.clone().addScaledVector(n, -hint.dot(n))
  if (u.lengthSq() < 1e-6) u.set(0, 0, -1)
  u.normalize()
  return [S.clone().addScaledVector(n, r).addScaledVector(u, h), T]
}

// The figure is animator-core's BODY (human proportions, sized so the hands'
// home is where the presets centre their paths); every part below is placed
// from its joints and lengths, so changing a proportion there reshapes the
// whole figure consistently.
/** Shoulder joints at rest, hand 0 then hand 1. */
export const SHOULDER: Vec3[] = BODY.shoulders
export const ARM = { upper: BODY.upperArm, fore: BODY.forearm, r: 0.02 * BODY.height }

// Pole vector (elbow direction) for solveElbow. Anchored at a point beside the
// hips/lower ribs instead of a hand-tuned constant direction, so the elbow
// tucks down near the core as a consequence of the geometry; for extreme
// reaches the anchor blends toward an elevated, outward point so high/wide
// patterns lift the elbow rather than keeping it pinned at the hips. The core
// anchor sits just outside the hip (not on the body midline): an anchor
// directly below the shoulder projects to a nearly pure-backward pole vector,
// which buries the elbow inside the torso envelope and makes the arm read as
// a straight stick from the frontal home camera. All offsets are shoulder-
// relative (hand 0's sign; x mirrors) so the walk offset cancels.
// HAND_REST is the hands' home (upper arm hanging, forearm level and
// forward), the neutral reference for the elbow-lift ramp.
const HINT_CORE: Vec3 = [5, -4, -46]
const HINT_EXTREME: Vec3 = [23, -4, -11]
const HAND_REST: Vec3 = [
  BODY.handHome[0][0] - BODY.shoulders[0][0],
  BODY.handHome[0][1] - BODY.shoulders[0][1],
  BODY.handHome[0][2] - BODY.shoulders[0][2],
]
const HINT_RAMP = { start: 18, end: 50 } // cm of hand excursion from rest

export function elbowHint(hand: number, S: THREE.Vector3, target: THREE.Vector3): THREE.Vector3 {
  const sx = hand === 0 ? 1 : -1
  const dist = Math.hypot(
    target.x - (S.x + sx * HAND_REST[0]),
    target.y - (S.y + HAND_REST[1]),
    target.z - (S.z + HAND_REST[2]),
  )
  const t = Math.min(1, Math.max(0, (dist - HINT_RAMP.start) / (HINT_RAMP.end - HINT_RAMP.start)))
  return new THREE.Vector3(
    sx * (HINT_CORE[0] + (HINT_EXTREME[0] - HINT_CORE[0]) * t),
    HINT_CORE[1] + (HINT_EXTREME[1] - HINT_CORE[1]) * t,
    HINT_CORE[2] + (HINT_EXTREME[2] - HINT_CORE[2]) * t,
  )
}

export interface Rig {
  body: THREE.Group
  /** Shared by the figure's meshes, so recoloring them recolors the figure. */
  materials: { clothes: THREE.MeshStandardMaterial; skin: THREE.MeshStandardMaterial }
  /** Per hand; the shoulder ball moves with the arm, since a far reach pulls the shoulder along. */
  arms: { shoulder: THREE.Mesh; upper: THREE.Mesh; fore: THREE.Mesh }[]
}

// CapsuleGeometry(radius, length, capSubdivisions, radialSegments) -- `length`
// is the straight cylindrical section only, so a capsule's true end-to-end
// span is `length + 2 * radius`. Solved backwards from each part's original
// cylinder height/radius so overall proportions match the rig this replaces.
const capsule = (span: number, radius: number, capSubdivisions: number, radialSegments: number) =>
  new THREE.CapsuleGeometry(
    radius,
    Math.max(0.1, span - 2 * radius),
    capSubdivisions,
    radialSegments,
  )

export function buildJuggler(scene: THREE.Scene, palette: ScenePalette): Rig {
  const skin = new THREE.MeshStandardMaterial({ color: palette.skin, roughness: 0.85 })
  const cloth = new THREE.MeshStandardMaterial({ color: palette.clothes, roughness: 0.95 })
  const { height: H, planeY, hipZ, shoulderZ, chinZ, topZ, ankleZ } = BODY
  const vertical = (mesh: THREE.Mesh, x: number, z0: number, z1: number) => {
    mesh.rotation.x = Math.PI / 2
    mesh.position.set(x, planeY, (z0 + z1) / 2)
    return mesh
  }

  const body = new THREE.Group()
  // Torso: hips to just above the shoulder joints, tapering from the
  // shoulders (whose joints sit at its upper corners) to the waist, and
  // about half as deep as it is wide.
  const torsoTop = shoulderZ + 0.02 * H
  const chest = BODY.shoulderWidth / 2 - ARM.r
  const torso = vertical(
    new THREE.Mesh(new THREE.CylinderGeometry(chest, 0.75 * chest, torsoTop - hipZ, 20), cloth),
    0,
    hipZ,
    torsoTop,
  )
  torso.scale.set(1, 1, 0.55)
  // A shallow dome across the top rounds the shoulders off.
  const yoke = new THREE.Mesh(new THREE.SphereGeometry(chest, 20, 10), cloth)
  yoke.position.set(0, planeY, torsoTop)
  yoke.scale.set(1, 0.55, 0.3)
  const hips = new THREE.Mesh(new THREE.SphereGeometry(BODY.hipWidth / 2, 14, 10), cloth)
  hips.position.set(0, planeY, hipZ)
  hips.scale.set(1, 0.65, 0.6)
  const neck = vertical(
    new THREE.Mesh(capsule(chinZ - shoulderZ + 0.02 * H, ARM.r, 4, 8), skin),
    0,
    shoulderZ,
    chinZ + 0.02 * H,
  )
  // Head: chin to crown, narrower than it is deep.
  const headR = (topZ - chinZ) / 2
  const head = new THREE.Mesh(new THREE.SphereGeometry(headR, 18, 14), skin)
  head.position.set(0, planeY, chinZ + headR)
  head.scale.set(0.75, 0.9, 1)
  body.add(torso, yoke, hips, neck, head)
  for (const [hipX] of BODY.hips) {
    const leg = vertical(
      new THREE.Mesh(capsule(hipZ - ankleZ / 2, 0.025 * H, 4, 10), cloth),
      hipX,
      ankleZ / 2,
      hipZ,
    )
    // The ankle sits over the back third of the foot.
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.055 * H, BODY.footLength, ankleZ), skin)
    foot.position.set(hipX, planeY + BODY.footLength / 6, ankleZ / 2)
    body.add(leg, foot)
  }
  scene.add(body)

  // Arms live at scene level (targets are world-space hand positions).
  // solveElbow's law-of-cosines placement keeps |S-E| == ARM.upper and
  // |E-T| == ARM.fore exactly (except the rare reach-clamped case, a fixed
  // -0.5cm), so each capsule can be baked at its true nominal length instead
  // of stretched via setLimb's per-frame Y-scale -- scaling a capsule (unlike
  // a cylinder) would squash its round caps into ellipsoids. The two
  // capsules' rounded ends meeting at the elbow read as a joint on their
  // own, so no separate elbow sphere is needed.
  const arms = [0, 1].map(() => {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(ARM.r * 1.15, 10, 8), cloth)
    const upper = new THREE.Mesh(capsule(ARM.upper, ARM.r, 4, 8), cloth)
    const fore = new THREE.Mesh(capsule(ARM.fore, ARM.r * 0.85, 4, 8), skin)
    scene.add(shoulder, upper, fore)
    return { shoulder, upper, fore }
  })
  return { body, materials: { clothes: cloth, skin }, arms }
}

// The hand's shape, shown with its pose: a palm under the held prop, with
// three-jointed fingers that close round it. In its own frame y runs along
// the forearm toward the fingertips and z is the palm's normal (the side the
// palm faces), so the palm sits at -z and the fingers curl up toward +z. The
// frame's origin is the prop's centre; the forearm joins the palm at the
// wrist, at the palm's back edge.
const PALM_Z = -4.6
const PALM_HALF = 3.1
const WRIST_Y = -PALM_HALF
// Each finger's bones (length, cm) and how far each joint bends when the
// hand is closed, sized so the closed fingers lie round a 4.2 cm prop.
const BONES = [
  { len: 2.6, bend: (45 * Math.PI) / 180 },
  { len: 2.6, bend: (45 * Math.PI) / 180 },
  { len: 2.0, bend: (10 * Math.PI) / 180 },
]

export interface HandShape {
  group: THREE.Group
  /** Per finger, the joints that bend with the curl. */
  joints: THREE.Group[][]
}

export function buildHandShape(material: THREE.Material): HandShape {
  const group = new THREE.Group()
  const palm = new THREE.Mesh(new THREE.BoxGeometry(7, 2 * PALM_HALF, 0.9), material)
  palm.position.set(0, 0, PALM_Z)
  group.add(palm)
  const joints: THREE.Group[][] = []
  for (const x of [-2.6, -0.9, 0.9, 2.6]) {
    const finger: THREE.Group[] = []
    let parent: THREE.Object3D = group
    let at = new THREE.Vector3(x, PALM_HALF, PALM_Z)
    for (const bone of BONES) {
      const joint = new THREE.Group()
      joint.position.copy(at)
      const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.8, bone.len - 1.6, 3, 6), material)
      mesh.position.set(0, bone.len / 2, 0)
      joint.add(mesh)
      parent.add(joint)
      finger.push(joint)
      parent = joint
      at = new THREE.Vector3(0, bone.len, 0)
    }
    joints.push(finger)
  }
  return { group, joints }
}

const AXIS_UP = new THREE.Vector3(0, 0, 1)

/** The side the palm faces, for a forearm along `forearm` turned `twist` turns from palm up. */
export function palmNormal(hand: number, forearm: THREE.Vector3, twist: number): THREE.Vector3 {
  const y = forearm.clone().normalize()
  // the palm faces up where the forearm is level, tipping with it
  const z = AXIS_UP.clone().addScaledVector(y, -AXIS_UP.dot(y))
  if (z.lengthSq() < 1e-6) z.set(0, 1, 0)
  // the left hand turns the other way, so both hands do the same
  return z.normalize().applyAxisAngle(y, (hand === 0 ? -1 : 1) * twist * 2 * Math.PI)
}

/**
 * Where the wrist is when the hand holds a prop at `at`: behind the palm and
 * under it (or over it, for a hand turned palm down).
 */
export function wristFor(
  hand: number,
  at: THREE.Vector3,
  forearm: THREE.Vector3,
  twist: number,
): THREE.Vector3 {
  const y = forearm.clone().normalize()
  const z = palmNormal(hand, y, twist)
  return at.clone().addScaledVector(y, WRIST_Y).addScaledVector(z, PALM_Z)
}

/**
 * Places a hand shape holding a prop at `at`, on a forearm running along
 * `forearm`: palm up turned `twist` turns about it, fingers `curl` closed.
 */
export function poseHand(
  shape: HandShape,
  hand: number,
  at: THREE.Vector3,
  forearm: THREE.Vector3,
  twist: number,
  curl: number,
) {
  const y = forearm.clone().normalize()
  const z = palmNormal(hand, y, twist)
  const x = new THREE.Vector3().crossVectors(y, z)
  shape.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
  shape.group.position.copy(at)
  for (const finger of shape.joints) {
    finger.forEach((joint, i) => (joint.rotation.x = -curl * BONES[i].bend))
  }
}
