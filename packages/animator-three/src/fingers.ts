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

// A hand that knows the prop it holds closes each digit until it touches it
// instead: from OPEN, bent back a little, toward a fist.
const OPEN = { finger: [-0.35, 0, 0], thumb: [-0.5, -0.15] }
const FIST = {
  finger: { bend: [1.5, 1.6, 1.2], aside: 0 },
  thumb: { bend: [0.3, 0.5], aside: 0.9 },
}
/** How much further than round a handle (HANDLE_CURL) the fingers round it may close. */
const TIGHTEN = 1.4
/** The steps a digit closes in while looking for the prop, and the halvings that then place it. */
const CLOSE_STEPS = 8
const CLOSE_HALVINGS = 4
/** How far behind the joint before it each joint starts to close, so a finger wraps from its base. */
const CLOSE_LAG = 0.25
/** How many of its vertices stand for the skin of a finger segment, and of the palm. */
const SKIN_POINTS = 16
const PALM_POINTS = 60
/** How far (cm) off the palm, and into it, a held prop is looked for (HandFingers.rest). */
const REST_RANGE = [-4, 3] as const
/** How much faster than the distance to it a prop's surface may grow, with room to spare. */
const STEEPEST = 1.5
/** How far, in metres, the fingertips are from the wrist. */
const HAND_SPAN = 0.21

/** How a digit is closed: each joint's bend, and how far the first swings sideways, radians. */
interface Closure {
  bend: number[]
  aside: number
}
interface DigitCurl extends Closure {
  aslant: number
}
/**
 * The hand closed round a club's handle lying diagonally across it
 * (animator-core's HANDLE_ANGLE), radians, as a juggler holds one: the
 * thumb and the index finger reach along the handle toward the body, on
 * either side of it, and the other three close round it. `bend` closes each
 * joint, `aslant` tips the way it bends toward the thumb, over the handle
 * rather than beside it, and `aside` swings the first joint toward the
 * little finger (negative: out along the handle).
 */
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
export const HANDLE_AT = new THREE.Vector3(0.005, -0.08, 0.025)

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
  /**
   * How far a point of the scene (cm) is outside the props at the hand,
   * negative inside: the fingers stop where they touch them. It may change
   * the point. Left out, they close as far as round a ball or a handle.
   */
  surface?: (p: THREE.Vector3) => number
  /** Whether it holds them, to close onto, or they only come or go, to stay out of. */
  holds?: boolean
}

/** `count` of the points, spread over all of them: each the farthest from those before. */
function spread(points: THREE.Vector3[], count: number): THREE.Vector3[] {
  if (points.length <= count) return points
  const picked = [points[0]]
  const far = points.map((p) => p.distanceToSquared(points[0]))
  while (picked.length < count) {
    const next = points[far.indexOf(Math.max(...far))]
    picked.push(next)
    points.forEach((p, i) => (far[i] = Math.min(far[i], p.distanceToSquared(next))))
  }
  return picked
}

type Surface = NonNullable<HandGrip['surface']>

export interface HandFingers {
  /** Closes the fingers as `grip` says, `ease` (0 to 1) of the way there from how they are. */
  close(grip: HandGrip, ease?: number): void
  /** How far along `off`, away from the palm, a prop has to move (cm) for the palm to rest on it. */
  rest(surface: Surface, off: THREE.Vector3): number
}

/** A segment of a digit: its bone, and points of its skin in the bone's frame. */
interface FingerSegment {
  bone: THREE.Bone
  index: number
  skin: THREE.Vector3[]
  /** The ball round its skin. */
  round: THREE.Sphere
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
      return {
        bone: b,
        index: bones.length - 1,
        skin: [] as THREE.Vector3[],
        round: new THREE.Sphere(),
      }
    }
    const chain = (name: string, joints: THREE.Vector3[]) => {
      const made: FingerSegment[] = []
      joints.forEach((at, n) =>
        made.push(make(`${hand.name}${name}${n + 1}`, at, made[n - 1]?.bone ?? hand)),
      )
      return made
    }
    const fingers = FINGER_JOINTS.map((joints, n) => chain(`F${n + 1}`, joints))
    const thumb = chain('T', THUMB_JOINTS)
    const palm: THREE.Vector3[] = []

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
      if (parts[0][1] > 0.5) palm.push(v.clone().applyMatrix4(inverses[handIndex]))
      segments.forEach(({ index, skin }, n) => {
        reach *= past[n]
        const own = reach * (1 - (past[n + 1] ?? 0))
        parts.push([index, own])
        if (own > 0.5) skin.push(v.clone())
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

    // The segments' skin, so far in the mesh's frame, in their bones'. Each segment keeps
    // the ball round it too, to pass over the ones nowhere near a prop.
    for (const { index, skin, round } of [...fingers.flat(), ...thumb]) {
      const picked = spread(skin.splice(0), SKIN_POINTS)
      skin.push(...picked.map((p) => p.applyMatrix4(inverses[index])))
      round.setFromPoints(skin)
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
    const { lerp } = THREE.MathUtils
    const bend = (segments: FingerSegment[], { bend: angles, aside }: Closure) =>
      segments.forEach(({ bone }, n) => {
        bone.quaternion.setFromAxisAngle(axis, mirror * angles[n])
        if (n === 0) bone.quaternion.premultiply(swing.setFromAxisAngle(acrossAxis, aside))
      })
    const palmSkin = spread(palm, PALM_POINTS)
    const matrix = new THREE.Matrix4()
    const local = new THREE.Matrix4()
    const point = new THREE.Vector3()
    // The last segment from `first` on whose skin is in the prop, or -1, and how deep any is.
    let depth = 0
    const touching = (segments: FingerSegment[], first: number, surface: Surface) => {
      let last = -1
      depth = 0
      matrix.copy(hand.matrixWorld)
      const scale = matrix.getMaxScaleOnAxis()
      segments.forEach(({ bone, skin, round }, n) => {
        matrix.multiply(local.compose(bone.position, bone.quaternion, bone.scale))
        if (n < first) return
        const middle = surface(point.copy(round.center).applyMatrix4(matrix))
        if (middle > round.radius * scale * STEEPEST) return
        let nearest = Infinity
        for (const p of skin)
          nearest = Math.min(nearest, surface(point.copy(p).applyMatrix4(matrix)))
        if (nearest < 0) last = n
        depth = Math.max(depth, -nearest)
      })
      return last
    }
    // How far a joint has closed when the digit is `u` of the way, `after` joints past the first.
    const lagged = (u: number, after: number, joints: number) =>
      THREE.MathUtils.clamp(u * (1 + (joints - 1) * CLOSE_LAG) - after * CLOSE_LAG, 0, 1)
    // How a digit closes from `open` toward `shut`, stopping where it touches:
    // all its joints bend together, and once a segment touches, it and those
    // before it stay while the ones past it close further.
    const closeOnto = (
      segments: FingerSegment[],
      open: Closure,
      shut: Closure,
      surface: Surface,
    ) => {
      const at: Closure = { bend: [...open.bend], aside: open.aside }
      let touches = false
      for (let first = 0; first < segments.length;) {
        const start = [...at.bend]
        const to = (u: number) => {
          for (let n = first; n < start.length; n++)
            at.bend[n] = lerp(start[n], shut.bend[n], lagged(u, n - first, start.length))
          if (first === 0) at.aside = lerp(open.aside, shut.aside, u)
          bend(segments, at)
          return touching(segments, first, surface)
        }
        let step = 0
        let hit = to(0)
        // In the prop already when open: it goes to where it is the least in it.
        if (hit >= 0 && first === 0) {
          let best = { u: 0, depth }
          for (let k = 1; k <= CLOSE_STEPS && best.depth > 0; k++) {
            to(k / CLOSE_STEPS)
            if (depth < best.depth) best = { u: k / CLOSE_STEPS, depth }
          }
          to(best.u)
          touches = true
          break
        }
        while (hit < 0 && step < CLOSE_STEPS) hit = to(++step / CLOSE_STEPS)
        if (hit < 0) break
        touches = true
        if (step > 0) {
          let [free, touch] = [(step - 1) / CLOSE_STEPS, step / CLOSE_STEPS]
          for (let k = 0; k < CLOSE_HALVINGS; k++) {
            const mid = (free + touch) / 2
            const seg = to(mid)
            if (seg < 0) free = mid
            else [touch, hit] = [mid, seg]
          }
          to(free)
        }
        first = hit + 1
      }
      return { ...at, touches }
    }
    // A digit's pose round a ball, a handle (`grip`), or between the two.
    const between = (ball: Closure, grip: Closure, handle: number): Closure => ({
      bend: ball.bend.map((b, n) => lerp(b, grip.bend[n], handle)),
      aside: lerp(ball.aside, grip.aside, handle),
    })
    const slant = (handle: number, grip: DigitCurl) =>
      axis.copy(bendAxis).applyAxisAngle(acrossAxis, handle * grip.aslant)
    const closeDigit = (
      segments: FingerSegment[],
      part: 'finger' | 'thumb',
      grip: DigitCurl,
      { handle, surface }: HandGrip,
    ) => {
      slant(handle, grip)
      if (!surface)
        return { ...between({ bend: CURL[part], aside: 0 }, grip, handle), touches: true }
      const tight = grip.bend.map((b) => (b > 0.5 ? b * TIGHTEN : b))
      const shut = between(FIST[part], { bend: tight, aside: grip.aside }, handle)
      const open = {
        bend: OPEN[part].map((o, n) => Math.min(o, shut.bend[n])),
        aside: 0,
      }
      return closeOnto(segments, open, shut, surface)
    }
    const palmRound = new THREE.Sphere().setFromPoints(palmSkin)
    // How each digit is closed at the moment, to ease from.
    const closed: (Closure | undefined)[] = []
    out.push({
      close(grip, ease = 1) {
        const curl = THREE.MathUtils.clamp(grip.curl, 0, 1)
        // A prop out of a finger's reach of the hand is none to an empty one.
        if (grip.surface && !grip.holds) {
          const away = grip.surface(point.setFromMatrixPosition(hand.matrixWorld))
          const span = HAND_SPAN * hand.matrixWorld.getMaxScaleOnAxis()
          if (away > span * STEEPEST) grip = { ...grip, surface: undefined }
        }
        const digits = [...fingers, thumb].map((segments, d) => {
          const [part, held] =
            d < fingers.length
              ? (['finger', HANDLE_CURL.fingers[d]] as const)
              : (['thumb', HANDLE_CURL.thumb] as const)
          return { segments, held, closure: closeDigit(segments, part, held, grip) }
        })
        digits.forEach(({ segments, held, closure }, d) => {
          let { bend: angles, aside } = closure
          // A finger beside a ball rather than on it closes as its neighbour does.
          if (!closure.touches && d < fingers.length) {
            const beside = digits
              .slice(0, fingers.length)
              .filter(({ closure: c }) => c.touches)
              .sort((a, b) => Math.abs(digits.indexOf(a) - d) - Math.abs(digits.indexOf(b) - d))[0]
            const as = beside?.closure ?? { bend: CURL.finger, aside: 0 }
            ;({ bend: angles, aside } = between(as, closure, grip.handle))
          }
          // An empty hand is only as closed as its pose, and any hand opens as far as the prop needs.
          const pose =
            grip.surface && !grip.holds
              ? between(
                  { bend: CURL[d < fingers.length ? 'finger' : 'thumb'], aside: 0 },
                  held,
                  grip.handle,
                )
              : { bend: angles, aside }
          slant(grip.handle, held)
          const next = {
            bend: angles.map((a, n) => Math.min(a, curl * pose.bend[n])),
            aside: curl * pose.aside,
          }
          closed[d] = between(closed[d] ?? next, next, ease)
          bend(segments, closed[d]!)
        })
      },
      rest(surface, off) {
        const middle = surface(point.copy(palmRound.center).applyMatrix4(hand.matrixWorld))
        const size = palmRound.radius * hand.matrixWorld.getMaxScaleOnAxis()
        if (middle > (size + REST_RANGE[1]) * STEEPEST) return REST_RANGE[0]
        const skin = palmSkin.map((p) => p.clone().applyMatrix4(hand.matrixWorld))
        // Moving the prop off the palm is moving the palm away from it.
        const clear = (d: number) =>
          skin.every((p) => surface(point.copy(p).addScaledVector(off, -d)) >= 0)
        let [into, free]: [number, number] = [...REST_RANGE]
        // The nearest it is clear from there on: from outside in, then halved.
        if (!clear(free)) return free
        let d = free
        while (d > into && clear(d - 0.5)) d -= 0.5
        if (d <= into) return into
        ;[into, free] = [d - 0.5, d]
        for (let k = 0; k < 6; k++) {
          const mid = (into + free) / 2
          if (clear(mid)) free = mid
          else into = mid
        }
        return free
      },
    })
  }

  idx.needsUpdate = true
  wgt.needsUpdate = true
  skinned.bind(new THREE.Skeleton(bones, inverses), skinned.bindMatrix.clone())
  return { hands: out, palmSurface }
}
