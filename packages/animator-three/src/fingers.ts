import * as THREE from 'three'

// The mannequin's hands have fingers in the mesh but no bones for them: the
// whole hand is one rigid piece. This gives each hand a few, so a hand can
// close around a ball: a chain of two for the four fingers together and one
// of two for the thumb, with the hand's vertices re-weighted onto them. It
// is written for this model's hands (a hanging hand's fingers point down -y,
// its palm faces the body, its thumb is on the +z side, the joints sit where
// the finger segments' bands in the mesh are), measured from the mesh; the
// numbers below are offsets from the wrist in the model's own units (metres)
// and mirror for the left hand.

/** Joint offsets from the wrist bone, for the right hand (model's x < 0): x outward, y down, z forward. */
const JOINTS = {
  fingers: [new THREE.Vector3(-0.066, -0.102, 0.016), new THREE.Vector3(-0.066, -0.152, 0.016)],
  thumb: [new THREE.Vector3(-0.006, -0.047, 0.076), new THREE.Vector3(-0.006, -0.102, 0.076)],
}

/** Closed-fist bend of each joint, radians (the thumb's bends less). */
export const CURL = { fingers: [1.1, 1.3], thumb: [0.12, 0.2] }

/** How wide, in metres, the blend between two bones' weights is. */
const BLEND = 0.012

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

export interface HandFingers {
  fingers: [THREE.Bone, THREE.Bone]
  thumb: [THREE.Bone, THREE.Bone]
  /** The bend axis (in the hand's frame, which the finger bones share) and the direction that closes the hand. */
  axis: THREE.Vector3
  /** Closes the hand by `amount`, 0 open to 1 fist. */
  curl(amount: number): void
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
    const f1 = make(`${hand.name}F1`, JOINTS.fingers[0], hand)
    const f2 = make(`${hand.name}F2`, JOINTS.fingers[1], f1.bone)
    const t1 = make(`${hand.name}T1`, JOINTS.thumb[0], hand)
    const t2 = make(`${hand.name}T2`, JOINTS.thumb[1], t1.bone)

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
      const thumbness =
        smooth((v.z - (handPos.z + 0.047)) / 0.015) * smooth((0.035 - outward) / 0.01)
      const g = thumbness > 0.5 ? JOINTS.thumb : JOINTS.fingers
      const [a, b] = thumbness > 0.5 ? [t1, t2] : [f1, f2]
      const s1 = smooth((down - (-g[0].y - BLEND)) / (2 * BLEND))
      const s2 = smooth((down - (-g[1].y - BLEND)) / (2 * BLEND))
      // Hand keeps what is above the first joint; the first segment what is
      // between the joints; the second what is beyond.
      const parts: [number, number][] = [
        [handIndex, w * (1 - s1)],
        [a.index, w * s1 * (1 - s2)],
        [b.index, w * s1 * s2],
      ]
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

    // Bending about the world z axis (across the hand) in the hand's frame;
    // positive closes a right hand's fingers toward the body.
    const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(handQuat.clone().invert())
    const bend = (b: THREE.Bone, angle: number) =>
      b.quaternion.setFromAxisAngle(axis, mirror * angle)
    out.push({
      fingers: [f1.bone, f2.bone],
      thumb: [t1.bone, t2.bone],
      axis,
      curl(amount) {
        const c = Math.min(1, Math.max(0, amount))
        bend(f1.bone, c * CURL.fingers[0])
        bend(f2.bone, c * CURL.fingers[1])
        bend(t1.bone, c * CURL.thumb[0])
        bend(t2.bone, c * CURL.thumb[1])
      },
    })
  }

  idx.needsUpdate = true
  wgt.needsUpdate = true
  skinned.bind(new THREE.Skeleton(bones, inverses), skinned.bindMatrix.clone())
  return { hands: out, palmSurface }
}
