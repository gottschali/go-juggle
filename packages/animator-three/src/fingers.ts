import * as THREE from 'three'

// The mannequin's hands have fingers in the mesh but no bones for them: the
// whole hand is one rigid piece. This gives each hand a few, so a hand can
// close around a ball or a handle: a chain of three for each finger and one
// of two for the thumb, with the hand's vertices re-weighted onto them. It
// is written for this model's hands (a hanging hand's fingers point down -y,
// its palm faces the body, its thumb is on the +z side, the joints sit where
// the finger segments' bands in the mesh are), measured from the mesh; the
// numbers below are offsets from the wrist in the model's own units (metres)
// and mirror for the left hand.

/** Joint offsets from the wrist bone, for the right hand (model's x < 0): x outward, y down, z forward. */
const FINGER_Z = [0.061, 0.033, 0.003, -0.025] // the middle of each finger, index to little
const FINGER_JOINTS = FINGER_Z.map((z) =>
  [-0.102, -0.152, -0.182].map((y) => new THREE.Vector3(-0.066, y, z)),
)
const THUMB_JOINTS = [
  new THREE.Vector3(-0.006, -0.047, 0.076),
  new THREE.Vector3(-0.006, -0.102, 0.076),
]

/** Closed-fist bend of each joint, radians (the thumb's bends less): what cups a ball. */
export const CURL = { finger: [1.1, 1.3, 0], thumb: [0.12, 0.2] }

/**
 * The hand closed round a club's handle lying diagonally across it
 * (animator-core's HANDLE_ANGLE), radians, as a juggler holds one: the
 * thumb and the index finger reach along the handle toward the body, on
 * either side of it, and the other three close round it. `bend` closes each
 * joint, `aslant` tips the way it bends toward the thumb, over the handle
 * rather than beside it, and `aside` swings the first joint toward the
 * little finger (negative: out along the handle).
 */
interface DigitCurl {
  bend: number[]
  aslant: number
  aside: number
}
export const HANDLE_CURL: { fingers: DigitCurl[]; thumb: DigitCurl } = {
  fingers: [
    { bend: [-0.15, 0.05, 0.1], aslant: 0.3, aside: -0.6 },
    { bend: [0.75, 1.4, 1.0], aslant: 0.5, aside: -0.05 },
    { bend: [0.85, 1.45, 1.0], aslant: 0.5, aside: 0 },
    { bend: [0.95, 1.5, 1.0], aslant: 0.5, aside: 0 },
  ],
  thumb: { bend: [-0.22, -0.08], aslant: 0, aside: -0.42 },
}

/** Where a held handle's middle is, from the wrist: between the thumb and the fingers' roots. */
export const HANDLE_AT = new THREE.Vector3(-0.031, -0.08, 0.025)

/** How wide, in metres, the blend between two bones' weights is. */
const BLEND = 0.012

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

/** How a hand is closed: how far, 0 open to 1 closed, and round what, 0 a ball to 1 a handle. */
export interface HandGrip {
  curl: number
  handle: number
}

export interface HandFingers {
  close(grip: HandGrip): void
}

/**
 * Adds finger bones under each of `hands` (mirrored by the hand's side of the
 * body) and re-weights the mesh onto them. Call once, at rest, before anything
 * moves the skeleton. Also reports how far the palm face is from the hand bone.
 */
export function addFingers(
  skinned: THREE.SkinnedMesh,
  hands: THREE.Object3D[],
): { hands: HandFingers[]; palmSurface: number } {
  const skeleton = skinned.skeleton
  const geometry = skinned.geometry
  const pos = geometry.getAttribute('position')
  const idx = geometry.getAttribute('skinIndex')
  const wgt = geometry.getAttribute('skinWeight')

  const bones = [...skeleton.bones]
  const inverses = [...skeleton.boneInverses]
  const out: HandFingers[] = []
  let palmSurface = 0
  const handPos = new THREE.Vector3()
  const handQuat = new THREE.Quaternion()

  for (const hand of hands) {
    hand.updateWorldMatrix(true, false)
    hand.getWorldPosition(handPos)
    hand.getWorldQuaternion(handQuat)
    const handIndex = bones.indexOf(hand as THREE.Bone)
    const mirror = handPos.x < 0 ? 1 : -1 // right hand 1: joints' x offsets as listed

    const make = (name: string, offset: THREE.Vector3, parent: THREE.Object3D) => {
      const b = new THREE.Bone()
      b.name = name
      const world = handPos.clone().add(new THREE.Vector3(offset.x * mirror, offset.y, offset.z))
      b.position.copy(parent.worldToLocal(world.clone()))
      parent.add(b)
      b.updateWorldMatrix(true, false)
      // Same bind as the hand's, moved to the joint, so the bones start at rest:
      // inverse(world of the new bone) * world of the hand * the hand's inverse bind.
      const inv = b.matrixWorld
        .clone()
        .invert()
        .multiply(hand.matrixWorld)
        .multiply(skeleton.boneInverses[handIndex])
      bones.push(b)
      inverses.push(inv)
      return { bone: b, world, index: bones.length - 1 }
    }
    const chain = (name: string, joints: THREE.Vector3[]) => {
      const made: ReturnType<typeof make>[] = []
      joints.forEach((at, n) =>
        made.push(make(`${hand.name}${name}${n + 1}`, at, made[n - 1]?.bone ?? hand)),
      )
      return made
    }
    const fingers = FINGER_JOINTS.map((joints, n) => chain(`F${n + 1}`, joints))
    const thumb = chain('T', THUMB_JOINTS)

    // Which of the hand's vertices belong to the fingers and which to the
    // thumb, from where they are along the hand and across it.
    const v = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      let w = 0
      let slot = -1
      for (let k = 0; k < 4; k++) {
        if (idx.getComponent(i, k) === handIndex && wgt.getComponent(i, k) > 0) {
          w = wgt.getComponent(i, k)
          slot = k
        }
      }
      if (slot < 0 || w < 1e-4) continue
      v.fromBufferAttribute(pos, i)
      // How far the hand reaches toward the body from its bone: where its palm face is.
      if (w > 0.5) palmSurface = Math.max(palmSurface, (v.x - handPos.x) * mirror)
      const down = handPos.y - v.y // how far below the wrist
      const outward = (handPos.x - v.x) * mirror // how far out from the body side
      // The thumb: forward of the fingers (z), on the palm side of them (x), below its base.
      let thumbness = smooth((v.z - (handPos.z + 0.047)) / 0.015) * smooth((0.035 - outward) / 0.01)
      // Past the palm the two are apart, and nothing belongs to both.
      if (down > -FINGER_JOINTS[0][0].y - BLEND) thumbness = Math.round(thumbness)
      // The finger is the nearest across the hand.
      const off = FINGER_Z.map((z) => Math.abs(v.z - handPos.z - z))
      const finger = off.indexOf(Math.min(...off))
      const [joints, segments] =
        thumbness > 0 ? [THUMB_JOINTS, thumb] : [FINGER_JOINTS[finger], fingers[finger]]
      // Hand keeps what is above the first joint; each segment what is
      // between its joint and the next; the last what is beyond.
      const past = joints.map((g) => smooth((down - (-g.y - BLEND)) / (2 * BLEND)))
      // Where the thumb runs into the palm it moves with both.
      let reach = w * (thumbness || 1)
      const parts: [number, number][] = [[handIndex, w - reach * past[0]]]
      segments.forEach(({ index }, n) => {
        reach *= past[n]
        parts.push([index, reach * (1 - (past[n + 1] ?? 0))])
      })
      // Replace the hand's slot with these, in the slots the mesh has free or zero.
      const free: number[] = []
      for (let k = 0; k < 4; k++) if (k === slot || wgt.getComponent(i, k) < 1e-6) free.push(k)
      const keep = parts.filter(([, pw]) => pw > 1e-4)
      // Not enough room: fold the smallest into the first.
      while (keep.length > free.length) {
        keep.sort((p, q) => q[1] - p[1])
        const last = keep.pop()!
        keep[0][1] += last[1]
      }
      for (const k of free) wgt.setComponent(i, k, 0)
      keep.forEach(([bi, bw], n) => {
        idx.setComponent(i, free[n], bi)
        wgt.setComponent(i, free[n], bw)
      })
    }

    // The hand's axes in its own frame, which the finger bones share: bending
    // about the world z axis (across the hand), positive closing a right
    // hand's fingers toward the body, and swinging the thumb over the palm
    // about the world x axis.
    const toHand = handQuat.clone().invert()
    const bendAxis = new THREE.Vector3(0, 0, 1).applyQuaternion(toHand)
    const acrossAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(toHand)
    const axis = new THREE.Vector3()
    const swing = new THREE.Quaternion()
    // Closes a digit `curl` of the way to its pose round a ball (its bends) or
    // a handle, or between the two.
    const close = (
      segments: { bone: THREE.Bone }[],
      ball: number[],
      grip: DigitCurl,
      curl: number,
      handle: number,
    ) => {
      axis.copy(bendAxis).applyAxisAngle(acrossAxis, handle * grip.aslant)
      segments.forEach(({ bone }, n) => {
        const angle = curl * THREE.MathUtils.lerp(ball[n], grip.bend[n], handle)
        bone.quaternion.setFromAxisAngle(axis, mirror * angle)
        if (n === 0)
          bone.quaternion.premultiply(
            swing.setFromAxisAngle(acrossAxis, curl * handle * grip.aside),
          )
      })
    }
    out.push({
      close({ curl, handle }) {
        const c = THREE.MathUtils.clamp(curl, 0, 1)
        fingers.forEach((segments, f) =>
          close(segments, CURL.finger, HANDLE_CURL.fingers[f], c, handle),
        )
        close(thumb, CURL.thumb, HANDLE_CURL.thumb, c, handle)
      },
    })
  }

  idx.needsUpdate = true
  wgt.needsUpdate = true
  skinned.bind(new THREE.Skeleton(bones, inverses), skinned.bindMatrix.clone())
  return { hands: out, palmSurface }
}
