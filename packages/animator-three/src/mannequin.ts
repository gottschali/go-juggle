import * as THREE from 'three'
import { addFingers, HANDLE_AT, type HandGrip, type PropAt } from './fingers'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import {
  bodyFor,
  side,
  HUMAN_PROPORTIONS,
  type Body,
  type BodyProportions,
  type Pose,
  type Side,
  type Vec3,
} from '@gojuggle/animator-core'

// A skinned humanoid (a glTF with a Mixamo-style bone set, such as
// stylized-mannequin-rigged.glb) driven by animator-core's skeleton.
//
// The skeleton is built from the model's own proportions, so every bone has
// the length the model's bone has and the retargeting only has to aim:
// each bone's world rotation is the shortest turn from its rest direction to
// the direction the pose gives it (limbs), or the pose joint's rotation
// applied to its rest rotation (spine, neck, head, feet). Rolls about a
// limb's own axis are not driven.

/** The model's bones by the names a Mixamo-style rig gives them (`Left` is the model's left, the juggler's side 1). */
const BONE = {
  hips: 'Hips',
  spine: ['Spine02', 'Spine01', 'Spine'],
  neck: 'neck',
  head: 'Head',
  clavicle: (s: Side) => (s === 0 ? 'RightShoulder' : 'LeftShoulder'),
  arm: (s: Side) => (s === 0 ? 'RightArm' : 'LeftArm'),
  fore: (s: Side) => (s === 0 ? 'RightForeArm' : 'LeftForeArm'),
  hand: (s: Side) => (s === 0 ? 'RightHand' : 'LeftHand'),
  upLeg: (s: Side) => (s === 0 ? 'RightUpLeg' : 'LeftUpLeg'),
  leg: (s: Side) => (s === 0 ? 'RightLeg' : 'LeftLeg'),
  foot: (s: Side) => (s === 0 ? 'RightFoot' : 'LeftFoot'),
  toe: (s: Side) => (s === 0 ? 'RightToeBase' : 'LeftToeBase'),
}

export interface RiggedModel {
  /** Add to the scene; its transform puts the model in the scene's frame and size. */
  group: THREE.Group
  /** The body whose proportions are the model's: pass it to `solvePose`. */
  body: Body
  /** Where a handle sits on the hand (HandHold.at); any other prop sits where `body` has it. */
  handleAt: Vec3
  /**
   * Poses the figure, its fingers `ease` (0 to 1, all of it by default) of the
   * way to `grips` (how each hand's are closed).
   */
  update(pose: Pose, grips?: [HandGrip, HandGrip], ease?: number): void
  /** How far off its palm (cm) a hand posed so has a prop to move to rest on it. */
  rest(hand: 0 | 1, pose: Pose, prop: PropAt): number
  dispose(): void
}

const FORWARD = new THREE.Vector3(0, 1, 0)
const OPEN_HAND: HandGrip = { curl: 0.15, handle: 0 }

/**
 * Where a held ball sits on the hand, from the wrist bone's default grip point:
 * along the hand (+ toward the fingers) and across it (+ toward the thumb), in
 * metres of the model. Tuned by eye so the ball is in the middle of the palm
 * with the fingers closed around it and the thumb beside it.
 */
const GRIP_SHIFT = { along: -0.012, side: -0.017 }

/** About the radius of a juggling ball, which is what the hand is drawn holding. */
const HELD_PROP_RADIUS_CM = 4.2

const v = (a: readonly [number, number, number]) => new THREE.Vector3(a[0], a[1], a[2])

/**
 * Loads the model at `url`. Rejects when a bone the retargeting needs is
 * missing, so a host can fall back to another figure.
 */
export async function loadRiggedModel(url: string): Promise<RiggedModel> {
  const gltf = await new GLTFLoader().loadAsync(url)
  return rigMannequin(gltf.scene)
}

export function rigMannequin(root: THREE.Group): RiggedModel {
  const bones = new Map<string, THREE.Object3D>()
  let skinned: THREE.SkinnedMesh | undefined
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones.set(o.name, o)
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned = o as THREE.SkinnedMesh
  })
  const bone = (name: string) => {
    const b = bones.get(name)
    if (!b) throw new Error(`rigged model has no bone ${name}`)
    return b
  }
  const need = [
    BONE.hips,
    ...BONE.spine,
    BONE.neck,
    BONE.head,
    ...([0, 1] as const).flatMap((s) => [
      BONE.clavicle(s),
      BONE.arm(s),
      BONE.fore(s),
      BONE.hand(s),
      BONE.upLeg(s),
      BONE.leg(s),
      BONE.foot(s),
      BONE.toe(s),
    ]),
  ]
  need.forEach(bone)
  if (!skinned) throw new Error('rigged model has no skinned mesh')

  // The model's own frame: y up, facing +z, its left on +x. Measure it there.
  root.updateMatrixWorld(true)
  // Fingers first, while the model is still in its own frame and at rest.
  const { hands: fingers, palmSurface } = addFingers(skinned, [
    bone(BONE.hand(0)),
    bone(BONE.hand(1)),
  ])
  // The mesh's own bounds, in the same units as the bones' world positions (not
  // through the mesh node's matrix, which carries the armature's 0.01 scale).
  skinned.geometry.computeBoundingBox()
  const box = skinned.geometry.boundingBox!
  const H = box.max.y - box.min.y
  const floor = box.min.y
  const at = (n: string) => bone(n).getWorldPosition(new THREE.Vector3())
  const y = (n: string) => at(n).y - floor
  const dist = (a: string, b: string) => at(a).distanceTo(at(b))

  const hipY = (y(BONE.upLeg(0)) + y(BONE.upLeg(1))) / 2
  const legs = hipY / H
  const shoulderY = (y(BONE.arm(0)) + y(BONE.arm(1))) / 2
  const trunk = (shoulderY - hipY) / H
  const neck = (y(BONE.head) - shoulderY) / H
  const proportions: BodyProportions = {
    ...HUMAN_PROPORTIONS,
    legs,
    trunk,
    neck,
    head: 1 - legs - trunk - neck,
    shoulderWidth: dist(BONE.arm(0), BONE.arm(1)) / H,
    hipWidth: (2 * dist(BONE.upLeg(0), BONE.upLeg(1))) / H,
    upperArm: dist(BONE.arm(0), BONE.fore(0)) / H,
    forearm: dist(BONE.fore(0), BONE.hand(0)) / H,
    ankle: y(BONE.foot(0)) / H,
    thigh: dist(BONE.upLeg(0), BONE.leg(0)) / H,
    footLength: (at(BONE.toe(0)).z - at(BONE.foot(0)).z) / 0.4 / H,
  }
  // A held prop rests on the palm face: its centre is the face's distance off the
  // bone plus the prop's radius.
  const solid = bodyFor({ ...proportions, palm: proportions.palm + GRIP_SHIFT.along / H })
  const body: Body = {
    ...solid,
    palmDepth: palmSurface * (solid.height / H) + HELD_PROP_RADIUS_CM,
    palmSide: GRIP_SHIFT.side * (solid.height / H),
  }

  // Model frame -> scene frame (x lateral with the juggler's right on +x,
  // y forward, z up), scaled to the body's height, feet on the floor.
  const k = body.height / H
  const group = new THREE.Group()
  group.matrixAutoUpdate = false
  // Rows: scene x = -k * model x, scene y = k * model z, scene z = k * model y - k * floor.
  group.matrix.set(-k, 0, 0, 0, 0, 0, k, 0, 0, k, 0, -k * floor, 0, 0, 0, 1)
  group.add(root)
  group.updateMatrixWorld(true)

  // Rest state in the scene frame.
  const restQ = new Map<string, THREE.Quaternion>()
  const restP = new Map<string, THREE.Vector3>()
  for (const [name, b] of bones) {
    restQ.set(name, b.getWorldQuaternion(new THREE.Quaternion()))
    restP.set(name, b.getWorldPosition(new THREE.Vector3()))
  }
  const rq = (n: string) => restQ.get(n)!
  const rp = (n: string) => restP.get(n)!
  const restDir = (from: string, to: string) => rp(to).clone().sub(rp(from)).normalize()

  const parentQ = new THREE.Quaternion()
  const setWorldQuat = (name: string, q: THREE.Quaternion) => {
    const b = bone(name)
    b.parent!.getWorldQuaternion(parentQ)
    b.quaternion.copy(parentQ.invert().multiply(q))
    // Only its own: a bone further out is brought up to date when it is read.
    b.updateWorldMatrix(false, false)
  }
  const turn = (name: string, child: string, dir: THREE.Vector3) => {
    const d = new THREE.Quaternion().setFromUnitVectors(restDir(name, child), dir.normalize())
    setWorldQuat(name, d.multiply(rq(name)))
  }
  const delta = (name: string, d: readonly [number, number, number, number]) =>
    setWorldQuat(name, new THREE.Quaternion(d[0], d[1], d[2], d[3]).multiply(rq(name)))

  // Where the model's hips bone sits from its two hip joints, at rest.
  const hipsOffset = rp(BONE.hips)
    .clone()
    .sub(
      rp(BONE.upLeg(0))
        .clone()
        .add(rp(BONE.upLeg(1)))
        .multiplyScalar(0.5),
    )

  // The skeleton's hand has a neutral pose: forearm forward, palm toward the
  // middle, thumb up. This model's rest pose is an arm hanging a little out from
  // the body, so turning it by the plain shortest arc to a forward forearm leaves
  // it rolled by whatever that angle adds, and a twist the skeleton means as
  // "palm inward" would show as palm down. So the model's rest frame (along the
  // hand, palm face inward) is turned once onto the skeleton's neutral frame, and
  // the pose's rotation, which is relative to that, is applied on top.
  const handFrame = (along: THREE.Vector3, inward: THREE.Vector3) => {
    const palm = inward.clone().addScaledVector(along, -inward.dot(along)).normalize()
    return new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(along, palm), along, palm)
  }
  // The handle's place, measured in the model's frame, in the right hand's own:
  // off the palm, along the hand, toward the thumb.
  const [thumbward, along, palm] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  handFrame(restDir(BONE.fore(0), BONE.hand(0)), new THREE.Vector3(-1, 0, 0)).extractBasis(
    thumbward,
    along,
    palm,
  )
  // the group's axes: scene x = -model x, scene y = model z, scene z = model y
  const held = new THREE.Vector3(-HANDLE_AT.x, HANDLE_AT.z, HANDLE_AT.y).multiplyScalar(k)
  const handleAt: Vec3 = [held.dot(palm), held.dot(along), held.dot(thumbward)]
  const calibration = ([0, 1] as const).map((s) => {
    const inward = new THREE.Vector3(s === 0 ? -1 : 1, 0, 0)
    const rest = handFrame(restDir(BONE.fore(s), BONE.hand(s)), inward)
    const neutral = handFrame(FORWARD, inward)
    const toNeutral = new THREE.Quaternion().setFromRotationMatrix(
      neutral.multiply(rest.transpose()),
    )
    return {
      upperArm: rp(BONE.fore(s)).distanceTo(rp(BONE.arm(s))),
      /** Where the hand is from the elbow, in the forearm's own frame. */
      hangs: rp(BONE.hand(s))
        .clone()
        .sub(rp(BONE.fore(s)))
        .applyQuaternion(rq(BONE.fore(s)).clone().invert()),
      fore: toNeutral.clone().multiply(rq(BONE.fore(s))),
      hand: toNeutral.clone().multiply(rq(BONE.hand(s))),
    }
  })

  const slerp = (a: readonly number[], b: readonly number[], t: number) =>
    new THREE.Quaternion(a[0], a[1], a[2], a[3])
      .slerp(new THREE.Quaternion(b[0], b[1], b[2], b[3]), t)
      .toArray() as [number, number, number, number]

  const hips = bone(BONE.hips)
  const tmp = new THREE.Vector3()

  // The size of the hand bones in the scene, and a hand's place for `rest`.
  const handScale = bone(BONE.hand(0)).getWorldScale(new THREE.Vector3())
  const handAt = new THREE.Matrix4()
  return {
    group,
    body,
    handleAt,
    update(pose, grips = [OPEN_HAND, OPEN_HAND], ease = 1) {
      // Trunk: the hips follow the pelvis; the spine bones share the waist
      // and chest rotations between them.
      const pr = new THREE.Quaternion(...pose.pelvis.rot)
      const hipsPos = v(pose.pelvis.pos).add(hipsOffset.clone().applyQuaternion(pr))
      setWorldQuat(BONE.hips, pr.clone().multiply(rq(BONE.hips)))
      hips.position.copy(hips.parent!.worldToLocal(tmp.copy(hipsPos)))
      hips.updateWorldMatrix(false, false)
      delta(BONE.spine[0], pose.spine.rot)
      delta(BONE.spine[1], slerp(pose.spine.rot, pose.chest.rot, 0.5))
      delta(BONE.spine[2], pose.chest.rot)
      delta(BONE.neck, pose.neck.rot)
      delta(BONE.head, pose.head.rot)

      for (const s of [0, 1] as const) {
        // Arm: the collarbone points at where the shoulder goes (a far reach
        // pulls it along), the arm bones aim along the pose's.
        const clavicle = bone(BONE.clavicle(s))
        // The model's own arms are a few millimetres off the skeleton's, left and right
        // each their own way: the shoulder makes up for it, so the hand is where the pose has it.
        const P = (n: Parameters<typeof side>[0]) => v(pose[side(n, s)].pos)
        const upperArm = P('elbow').sub(P('shoulder')).normalize()
        const foreRot = new THREE.Quaternion(...pose[side('elbow', s)].rot).multiply(
          calibration[s].fore,
        )
        const shoulderGoal = P('wrist')
          .sub(calibration[s].hangs.clone().applyQuaternion(foreRot))
          .addScaledVector(upperArm, -calibration[s].upperArm)
        turn(
          BONE.clavicle(s),
          BONE.arm(s),
          shoulderGoal.clone().sub(clavicle.getWorldPosition(tmp)),
        )
        const arm = bone(BONE.arm(s))
        arm.position.copy(arm.parent!.worldToLocal(shoulderGoal.clone()))
        arm.updateWorldMatrix(false, false)
        turn(BONE.arm(s), BONE.fore(s), upperArm)
        // Forearm and hand take the pose's rotation, as the skeleton's neutral
        // hand (palm toward the middle, thumb up, forearm forward) is turned
        // to this model's own: see `calibration` above.
        const wristRot = new THREE.Quaternion(...pose[side('wrist', s)].rot)
        setWorldQuat(BONE.fore(s), foreRot)
        setWorldQuat(BONE.hand(s), wristRot.multiply(calibration[s].hand))

        fingers[s].close(grips[s], ease)

        // Leg.
        turn(BONE.upLeg(s), BONE.leg(s), P('knee').sub(P('hip')))
        turn(BONE.leg(s), BONE.foot(s), P('ankle').sub(P('knee')))
        delta(BONE.foot(s), pose[side('ankle', s)].rot)
        delta(BONE.toe(s), pose[side('toe', s)].rot)
      }
    },
    rest(hand, pose, prop) {
      const { pos, rot } = pose[side('wrist', hand)]
      const turned = new THREE.Quaternion(...rot)
      const off = new THREE.Vector3(hand === 0 ? -1 : 1, 0, 0).applyQuaternion(turned)
      handAt.compose(tmp.set(...pos), turned.multiply(calibration[hand].hand), handScale)
      return fingers[hand].rest(prop, off, handAt)
    },
    dispose() {
      root.traverse((o) => {
        const m = o as THREE.Mesh
        if (m.isMesh) {
          m.geometry.dispose()
          const mats = Array.isArray(m.material) ? m.material : [m.material]
          for (const mat of mats) {
            for (const val of Object.values(mat)) if (val instanceof THREE.Texture) val.dispose()
            mat.dispose()
          }
        }
      })
    },
  }
}
