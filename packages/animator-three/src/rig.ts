import * as THREE from 'three'
import {
  BODY,
  side,
  toeTipOffset,
  type JointName,
  type Pose,
  qRotate,
  type Quat,
  type Side,
  type Vec3,
} from '@gojuggle/animator-core'
import type { ScenePalette } from './types'

const UP_Y = new THREE.Vector3(0, 1, 0)

const vec = (v: Vec3) => new THREE.Vector3(v[0], v[1], v[2])
const quat = (q: Quat) => new THREE.Quaternion(q[0], q[1], q[2], q[3])

// Positions/orients a limb capsule between two points. Does NOT scale: the
// capsules are baked at the bones' true lengths (the skeleton keeps every
// bone length constant), and scaling a capsule would squash its round caps
// into ellipsoids.
export function setLimb(mesh: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  const dir = new THREE.Vector3().subVectors(b, a)
  const len = Math.max(dir.length(), 1e-4)
  mesh.position.copy(a).addScaledVector(dir, 0.5)
  mesh.quaternion.setFromUnitVectors(UP_Y, dir.multiplyScalar(1 / len))
}

// CapsuleGeometry(radius, length, capSubdivisions, radialSegments) -- `length`
// is the straight cylindrical section only, so a capsule's true end-to-end
// span is `length + 2 * radius`.
const capsule = (span: number, radius: number, capSubdivisions: number, radialSegments: number) =>
  new THREE.CapsuleGeometry(
    radius,
    Math.max(0.1, span - 2 * radius),
    capSubdivisions,
    radialSegments,
  )

/**
 * The drawn figure: solid parts hung on a skeleton. `update` moves every
 * part to where a pose (animator-core's `solvePose`) puts its joints, so
 * anything the pose can do (a bent spine, a turned head, a raised foot)
 * shows without the rig knowing about it.
 */
export interface Rig {
  group: THREE.Group
  /** Shared by the figure's meshes, so recoloring them recolors the figure. */
  materials: { clothes: THREE.MeshStandardMaterial; skin: THREE.MeshStandardMaterial }
  update(pose: Pose): void
  setVisible(visible: boolean): void
}

const ARM_R = 0.02 * BODY.height

/**
 * A part fixed to one joint's frame: its mesh sits `offset` from the joint
 * (in the joint's rotated frame) and turns with it.
 */
interface Attached {
  mesh: THREE.Mesh
  joint: JointName
  offset: Vec3
}

export function buildJuggler(scene: THREE.Scene, palette: ScenePalette): Rig {
  const skin = new THREE.MeshStandardMaterial({ color: palette.skin, roughness: 0.85 })
  const cloth = new THREE.MeshStandardMaterial({ color: palette.clothes, roughness: 0.95 })
  const H = BODY.height
  const group = new THREE.Group()
  scene.add(group)

  const attached: Attached[] = []
  const attach = (mesh: THREE.Mesh, joint: JointName, offset: Vec3 = [0, 0, 0]) => {
    group.add(mesh)
    attached.push({ mesh, joint, offset })
    return mesh
  }
  // A limb capsule from joint `a` to joint `b`.
  const limbs: { mesh: THREE.Mesh; a: JointName; b: JointName }[] = []
  const limb = (a: JointName, b: JointName, span: number, r: number, mat: THREE.Material) => {
    const mesh = new THREE.Mesh(capsule(span, r, 4, 8), mat)
    group.add(mesh)
    limbs.push({ mesh, a, b })
  }

  // Parts are modelled with their long axis on z (the joint's frame is the
  // body's: z along the bone for the torso and neck), so a mesh's rotation is
  // its joint's rotation.
  const zCylinder = (top: number, bottom: number, height: number) =>
    new THREE.CylinderGeometry(top, bottom, height, 20).rotateX(Math.PI / 2)

  const trunk = BODY.shoulderZ - BODY.hipZ
  const chest = BODY.shoulderWidth / 2 - ARM_R
  const waist = 0.85 * chest
  const hipR = 0.75 * chest
  // Lower and upper torso, each about half as deep as wide, hung on the
  // spine joints so bending or twisting the spine bends the figure.
  const lower = new THREE.Mesh(zCylinder(waist, hipR, 0.45 * trunk), cloth)
  lower.scale.set(1, 0.55, 1)
  attach(lower, 'pelvis', [0, 0, 0.225 * trunk])
  const upper = new THREE.Mesh(zCylinder(chest, waist, 0.55 * trunk + 0.02 * H), cloth)
  upper.scale.set(1, 0.55, 1)
  attach(upper, 'spine', [0, 0, 0.275 * trunk + 0.01 * H])
  // A shallow dome across the top rounds the shoulders off.
  const yoke = new THREE.Mesh(new THREE.SphereGeometry(chest, 20, 10), cloth)
  yoke.scale.set(1, 0.55, 0.3)
  attach(yoke, 'chest', [0, 0, 0.02 * H])
  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(BODY.hipWidth / 2, 14, 10), cloth)
  pelvis.scale.set(1, 0.65, 0.6)
  attach(pelvis, 'pelvis')

  limb('neck', 'head', BODY.topZ - BODY.chinZ, ARM_R, skin)
  // Head: chin to crown, narrower than it is deep. Its joint is a third of
  // the way up from the chin, which is where it nods.
  const headLen = BODY.topZ - BODY.chinZ
  const head = new THREE.Mesh(new THREE.SphereGeometry(headLen / 2, 18, 14), skin)
  head.scale.set(0.75, 0.9, 1)
  attach(head, 'head', [0, 0, 0.2 * headLen])

  const fl = BODY.footLength
  for (const s of [0, 1] as const) {
    limb(side('hip', s), side('knee', s), BODY.thigh, 0.025 * H, cloth)
    limb(side('knee', s), side('ankle', s), BODY.shank, 0.022 * H, cloth)
    // The ankle sits over the back third of the foot; the toe joint is at the ball.
    const heel = new THREE.Mesh(new THREE.BoxGeometry(0.055 * H, 0.733 * fl, BODY.ankleZ), skin)
    attach(heel, side('ankle', s), [0, 0.033 * fl, -BODY.ankleZ / 2])
    const toeTip = toeTipOffset()[1]
    const toe = new THREE.Mesh(new THREE.BoxGeometry(0.055 * H, toeTip, BODY.ankleZ), skin)
    attach(toe, side('toe', s), [0, toeTip / 2, BODY.ankleZ / 2])

    attach(
      new THREE.Mesh(new THREE.SphereGeometry(ARM_R * 1.15, 10, 8), cloth),
      side('shoulder', s),
    )
    limb(side('shoulder', s), side('elbow', s), BODY.upperArm, ARM_R, cloth)
    limb(side('elbow', s), side('wrist', s), BODY.forearmBone, ARM_R * 0.85, skin)
  }

  const tmpA = new THREE.Vector3()
  const tmpB = new THREE.Vector3()
  return {
    group,
    materials: { clothes: cloth, skin },
    update(pose) {
      for (const { mesh, joint, offset } of attached) {
        const j = pose[joint]
        const q = quat(j.rot)
        mesh.quaternion.copy(q)
        mesh.position.copy(vec(offset).applyQuaternion(q)).add(vec(j.pos))
      }
      for (const { mesh, a, b } of limbs)
        setLimb(mesh, tmpA.copy(vec(pose[a].pos)), tmpB.copy(vec(pose[b].pos)))
    },
    setVisible(v) {
      group.visible = v
    },
  }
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

/** The hand shape's own wrist offset: the stick figure's body is built with it (see STICK_PALM). */
export const STICK_PALM = { along: -WRIST_Y, depth: -PALM_Z }

/**
 * Places a hand shape on a posed arm: its frame has y along the forearm and z
 * out of the palm, with the origin at the palm point (the prop's centre), as
 * the skeleton's wrist rotation gives them. `curl` closes its fingers.
 */
export function poseHandShape(shape: HandShape, pose: Pose, hand: Side, curl: number) {
  const wrist = pose[side('wrist', hand)]
  const y = vec(qRotate(wrist.rot, [0, 1, 0]))
  const z = vec(qRotate(wrist.rot, [hand === 0 ? -1 : 1, 0, 0]))
  const x = new THREE.Vector3().crossVectors(y, z)
  shape.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
  shape.group.position.copy(vec(pose[side('palm', hand)].pos))
  for (const finger of shape.joints) {
    finger.forEach((joint, i) => (joint.rotation.x = -curl * BONES[i].bend))
  }
}
