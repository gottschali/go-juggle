import * as THREE from 'three'
import type { Vec3 } from '@gojuggle/animator-core'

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
  const Lmax = a + b - 0.5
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

export const SHOULDER: Vec3[] = [
  [13, -29, 125],
  [-13, -29, 125],
] // local, body plane behind the juggling plane (z lowered with the shorter-leg rig)
export const ARM = { upper: 33, fore: 31, r: 3.1 }

// Pole vector (elbow direction) for solveElbow. Anchored at a point beside the
// hips/lower ribs instead of a hand-tuned constant direction, so the elbow
// tucks down near the core as a consequence of the geometry; for extreme
// reaches the anchor blends toward an elevated, outward point so high/wide
// patterns lift the elbow rather than keeping it pinned at the hips. The core
// anchor sits just outside the hip (not on the body midline): an anchor
// directly below the shoulder projects to a nearly pure-backward pole vector,
// which buries the elbow inside the torso envelope and makes the arm read as
// a straight stick from the frontal home camera. All offsets are shoulder-
// relative (hand 0's sign; x mirrors) so the walk offset cancels: core anchor
// [±22, -13, 100], extreme anchor [±40, -13, 135], neutral hand rest
// [±20, 0, 100] (cascade throw/catch centroid at the choreo base height).
// HINT_* offsets stay hip-relative (the hips dropped with the shorter-leg rig,
// so these anchors ride down with them). HAND_REST is the neutral *hand*
// reference for the elbow-lift ramp; the hands still juggle at z~100, so its z
// offset shifts up with the lowered shoulder (was -46 at shoulder z140).
const HINT_CORE: Vec3 = [5, -4, -46]
const HINT_EXTREME: Vec3 = [23, -4, -11]
const HAND_REST: Vec3 = [3, 9, -31]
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
  arms: { upper: THREE.Mesh; fore: THREE.Mesh }[]
}

// CapsuleGeometry(radius, length, capSubdivisions, radialSegments) -- `length`
// is the straight cylindrical section only, so a capsule's true end-to-end
// span is `length + 2 * radius`. Solved backwards from each part's original
// cylinder height/radius so overall proportions match the rig this replaces.
const capsule = (span: number, radius: number, capSubdivisions: number, radialSegments: number) =>
  new THREE.CapsuleGeometry(radius, Math.max(0.1, span - 2 * radius), capSubdivisions, radialSegments)

export function buildJuggler(scene: THREE.Scene): Rig {
  const skin = new THREE.MeshStandardMaterial({ color: 0x8a93a5, roughness: 0.85 })
  const cloth = new THREE.MeshStandardMaterial({ color: 0x3b4657, roughness: 0.95 })

  // Upper body sits SHOULDER_DROP cm lower than a natural-proportion figure
  // (shorter legs) so the shoulder is closer to the z=100 juggling plane. That
  // frees arm reach for the dwell scoop -- the velocity-matched carry wants to
  // dip deeper for higher/faster throws, and with the shoulder 40cm above the
  // hands the arm maxed out at ~19cm. Legs are shortened by the same amount so
  // the feet stay on the floor and the juggling plane (ball flight) is
  // unchanged. Keep SHOULDER (rig + invariants mirror) in sync with this.
  const body = new THREE.Group()
  const torso = new THREE.Mesh(capsule(50, 11.75, 4, 12), cloth)
  torso.rotation.x = Math.PI / 2
  torso.position.set(0, -31, 107)
  const hips = new THREE.Mesh(new THREE.SphereGeometry(12.5, 14, 10), cloth)
  hips.position.set(0, -31, 83)
  hips.scale.set(1.1, 0.8, 0.7)
  const neck = new THREE.Mesh(capsule(10, 3.1, 4, 8), skin)
  neck.rotation.x = Math.PI / 2
  neck.position.set(0, -30, 135)
  const head = new THREE.Mesh(new THREE.SphereGeometry(8.6, 18, 14), skin)
  head.position.set(0, -29, 141)
  body.add(torso, hips, neck, head)
  for (const s of [1, -1]) {
    const leg = new THREE.Mesh(capsule(77, 3.9, 4, 10), cloth)
    leg.rotation.x = Math.PI / 2
    leg.position.set(s * 8.5, -31.5, 41.5)
    const foot = new THREE.Mesh(new THREE.BoxGeometry(8, 16, 5), skin)
    foot.position.set(s * 8.5, -27, 2.5)
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(3.5, 10, 8), cloth)
    shoulder.position.set(...SHOULDER[s === 1 ? 0 : 1])
    body.add(leg, foot, shoulder)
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
    const upper = new THREE.Mesh(capsule(ARM.upper, ARM.r, 4, 8), cloth)
    const fore = new THREE.Mesh(capsule(ARM.fore, ARM.r * 0.85, 4, 8), skin)
    scene.add(upper, fore)
    return { upper, fore }
  })
  return { body, arms }
}
