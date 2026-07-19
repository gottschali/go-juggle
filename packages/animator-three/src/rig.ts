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
  [17, -9, 146],
  [-17, -9, 146],
] // local, body plane behind the juggling plane
export const ARM = { upper: 33, fore: 31, r: 3.1 }
export const ELBOW_HINT = [new THREE.Vector3(1.2, -0.5, -1), new THREE.Vector3(-1.2, -0.5, -1)]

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

  const body = new THREE.Group()
  const torso = new THREE.Mesh(capsule(46, 11.75, 4, 12), cloth)
  torso.rotation.x = Math.PI / 2
  torso.position.set(0, -11, 122)
  const hips = new THREE.Mesh(new THREE.SphereGeometry(12.5, 14, 10), cloth)
  hips.position.set(0, -11, 98)
  hips.scale.set(1.1, 0.8, 0.7)
  const neck = new THREE.Mesh(capsule(8, 3.6, 4, 8), skin)
  neck.rotation.x = Math.PI / 2
  neck.position.set(0, -10, 150)
  const head = new THREE.Mesh(new THREE.SphereGeometry(8.6, 18, 14), skin)
  head.position.set(0, -9, 163)
  body.add(torso, hips, neck, head)
  for (const s of [1, -1]) {
    const leg = new THREE.Mesh(capsule(92, 3.9, 4, 10), cloth)
    leg.rotation.x = Math.PI / 2
    leg.position.set(s * 8.5, -11.5, 49)
    const foot = new THREE.Mesh(new THREE.BoxGeometry(8, 16, 5), skin)
    foot.position.set(s * 8.5, -7, 2.5)
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(4.6, 10, 8), cloth)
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
