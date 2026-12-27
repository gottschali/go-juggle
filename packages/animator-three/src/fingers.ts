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
/** How near (cm) to a prop's surface the palm rests on it. */
const REST_TOUCH = 0.01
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
export const HANDLE_AT = new THREE.Vector3(0.005, -0.083, 0.025)

/** How wide, in metres, the blend between two bones' weights is. */
const BLEND = 0.012

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

/** A prop where it is in the scene. */
export interface PropAt {
  /** How far a point (cm, in the prop's own frame) is outside it, negative inside. */
  surface: (p: THREE.Vector3) => number
  /** From the scene to the prop's frame. */
  toProp: THREE.Matrix4
}

/** How a hand is closed: how far, 0 open to 1 closed, and round what, 0 a ball to 1 a handle. */
export interface HandGrip {
  curl: number
  handle: number
  /**
   * The props at the hand: the fingers stop where they touch them. Left out,
   * they close as far as round a ball or a handle.
   */
  props?: PropAt[]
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

/** `p` moved by an affine matrix into `out`, without the division by w that Vector3's own makes. */
function place(p: THREE.Vector3, { elements: e }: THREE.Matrix4, out: THREE.Vector3) {
  const { x, y, z } = p
  out.x = e[0] * x + e[4] * y + e[8] * z + e[12]
  out.y = e[1] * x + e[5] * y + e[9] * z + e[13]
  out.z = e[2] * x + e[6] * y + e[10] * z + e[14]
  return out
}

export interface HandFingers {
  /** Closes the fingers as `grip` says, `ease` (0 to 1) of the way there from how they are. */
  close(grip: HandGrip, ease?: number): void
  /**
   * How far along `off`, away from the palm, a prop has to move (cm) for the
   * palm of a hand at `at` (its bone's place in the scene) to rest on it.
   */
  rest(prop: PropAt, off: THREE.Vector3, at: THREE.Matrix4): number
}

/** A segment of a digit: its bone, and points of its skin in the bone's frame. */
interface FingerSegment {
  bone: THREE.Bone
  index: number
  skin: THREE.Vector3[]
  /** The ball round its skin. */
  round: THREE.Sphere
  /** How far the skin reaches from its own joint and from each before it. */
  reach: number[]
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
        reach: [] as number[],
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
    for (const digit of [...fingers, thumb])
      digit.forEach(({ skin, reach }, n) => {
        let far = Math.max(...skin.map((p) => p.length()))
        for (let k = n; k >= 0; k--) {
          reach[k] = far
          far += digit[k].bone.position.length()
        }
      })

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
    const local = new THREE.Matrix4()
    const point = new THREE.Vector3()
    // Each prop's frame seen from the hand's bone and from each segment of the digit at hand.
    let near: { surface: PropAt['surface']; from: THREE.Matrix4; chain: THREE.Matrix4[] }[] = []
    let scale = 1
    const face = (props: PropAt[]) => {
      scale = hand.matrixWorld.getMaxScaleOnAxis()
      near = props.map(({ surface, toProp }) => ({
        surface,
        from: new THREE.Matrix4().multiplyMatrices(toProp, hand.matrixWorld),
        chain: FINGER_JOINTS[0].map(() => new THREE.Matrix4()),
      }))
    }
    // How far the points of a segment's skin are from the props, at least, and the most any is
    // in one: cut short by a point in one unless `deepest` asks for the worst.
    const clearance = ({ skin, round }: FingerSegment, n: number, deepest = false) => {
      let least = Infinity
      for (const { surface, chain } of near) {
        const middle = surface(place(round.center, chain[n], point)) / STEEPEST
        if (middle > round.radius * scale) {
          least = Math.min(least, middle - round.radius * scale)
          continue
        }
        for (const p of skin) {
          const out = surface(place(p, chain[n], point))
          least = Math.min(least, out < 0 ? out : out / STEEPEST)
          if (least < 0 && !deepest) return least
        }
      }
      return least
    }
    const follow = (segments: FingerSegment[]) =>
      segments.forEach(({ bone }, n) => {
        local.compose(bone.position, bone.quaternion, bone.scale)
        for (const { from, chain } of near)
          chain[n].multiplyMatrices(n === 0 ? from : chain[n - 1], local)
      })
    // How far a joint has closed when the digit is `u` of the way, `after` joints past the first.
    const lagged = (u: number, after: number, joints: number) =>
      Math.min(1, Math.max(0, u * (1 + (joints - 1) * CLOSE_LAG) - after * CLOSE_LAG))
    // How a digit closes from `open` toward `shut`, stopping where it touches:
    // all its joints bend together, and once a segment touches, it and those
    // before it stay while the ones past it close further.
    const closeOnto = (segments: FingerSegment[], open: Closure, shut: Closure) => {
      const at: Closure = { bend: [...open.bend], aside: open.aside }
      const joints = segments.length
      let touches = false
      for (let first = 0; first < joints;) {
        const start = [...at.bend]
        const to = (u: number) => {
          for (let n = first; n < joints; n++)
            at.bend[n] = lerp(start[n], shut.bend[n], lagged(u, n - first, joints))
          if (first === 0) at.aside = lerp(open.aside, shut.aside, u)
        }
        const pose = (u: number) => {
          to(u)
          bend(segments, at)
          follow(segments)
        }
        // The most a segment's skin moves on the way, and where it was last looked at with
        // how much of the way it is clear of the props around there.
        const travel = segments.map(({ reach }, n) => {
          let most = first === 0 ? Math.abs(shut.aside - open.aside) * reach[0] : 0
          for (let k = first; k <= n; k++)
            most += Math.abs(shut.bend[k] - start[k]) * (1 + (joints - 1) * CLOSE_LAG) * reach[k]
          return most * scale
        })
        const seen = segments.map(() => ({ u: 0, clear: -1 }))
        // The last segment whose skin is in a prop `u` of the way, or -1.
        const touching = (u: number) => {
          let posed = false
          for (let n = joints - 1; n >= first; n--) {
            if (Math.abs(u - seen[n].u) <= seen[n].clear) continue
            if (!posed) pose(u)
            posed = true
            const clear = clearance(segments[n], n)
            if (clear < 0) return n
            seen[n] = { u, clear: travel[n] > 0 ? clear / travel[n] : 1 }
          }
          return -1
        }
        const depth = (u: number) => {
          pose(u)
          return Math.max(0, ...segments.map((s, n) => -clearance(s, n, true)))
        }
        let step = 0
        let hit = touching(0)
        // In the prop already when open: it goes to where it is the least in it.
        if (hit >= 0 && first === 0) {
          let best = { u: 0, depth: depth(0) }
          for (let k = 1; k <= CLOSE_STEPS && best.depth > 0; k++) {
            const u = k / CLOSE_STEPS
            const deep = depth(u)
            if (deep < best.depth) best = { u, depth: deep }
          }
          to(best.u)
          touches = true
          break
        }
        while (hit < 0 && step < CLOSE_STEPS) hit = touching(++step / CLOSE_STEPS)
        if (hit < 0) {
          to(1)
          break
        }
        touches = true
        if (step > 0) {
          let [free, touch] = [(step - 1) / CLOSE_STEPS, step / CLOSE_STEPS]
          for (let k = 0; k < CLOSE_HALVINGS; k++) {
            const mid = (free + touch) / 2
            const seg = touching(mid)
            if (seg < 0) free = mid
            else [touch, hit] = [mid, seg]
          }
          to(free)
        } else to(0)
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
      { handle, props }: HandGrip,
    ) => {
      slant(handle, grip)
      if (!props) return { ...between({ bend: CURL[part], aside: 0 }, grip, handle), touches: true }
      const tight = grip.bend.map((b) => (b > 0.5 ? b * TIGHTEN : b))
      const shut = between(FIST[part], { bend: tight, aside: grip.aside }, handle)
      const open = {
        bend: OPEN[part].map((o, n) => Math.min(o, shut.bend[n])),
        aside: 0,
      }
      return closeOnto(segments, open, shut)
    }
    const skinPoint = new THREE.Vector3()
    const palmRound = new THREE.Sphere().setFromPoints(palmSkin)
    // How each digit is closed at the moment, to ease from.
    const closed: (Closure | undefined)[] = []
    out.push({
      close(grip, ease = 1) {
        const curl = THREE.MathUtils.clamp(grip.curl, 0, 1)
        // A prop out of a finger's reach of the hand is none to an empty one.
        if (grip.props && !grip.holds) {
          const span = HAND_SPAN * hand.matrixWorld.getMaxScaleOnAxis() * STEEPEST
          const props = grip.props.filter(
            ({ surface, toProp }) =>
              surface(place(point.setFromMatrixPosition(hand.matrixWorld), toProp, point)) <= span,
          )
          grip = { ...grip, props: props.length ? props : undefined }
        }
        if (grip.props) face(grip.props)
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
            grip.props && !grip.holds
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
      rest({ surface, toProp }, off, at) {
        const [into, free] = REST_RANGE
        local.multiplyMatrices(toProp, at)
        const size = palmRound.radius * at.getMaxScaleOnAxis()
        if (surface(place(palmRound.center, local, point)) > (size + free) * STEEPEST) return into
        // Moving the prop off the palm is moving the palm away from it, from outside in.
        const away = off.clone().transformDirection(toProp).negate()
        let rest: number = into
        for (const p of palmSkin) {
          place(p, local, skinPoint)
          // No nearer than its surface says it is, so it can come in by that much at once.
          for (let d: number = free; d > rest;) {
            const out = surface(point.copy(skinPoint).addScaledVector(away, d))
            if (out < REST_TOUCH) rest = d
            else d -= out / STEEPEST
          }
          if (rest === free) break
        }
        return rest
      },
    })
  }

  idx.needsUpdate = true
  wgt.needsUpdate = true
  skinned.bind(new THREE.Skeleton(bones, inverses), skinned.bindMatrix.clone())
  return { hands: out, palmSurface }
}
