import * as THREE from 'three'
import { TeapotGeometry } from 'three/examples/jsm/geometries/TeapotGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  flightTurn,
  heldEnd,
  PROP_TURNING,
  propMotion as turnedMotion,
  propTurn,
  segmentU,
  type FlightSeg,
  type PropMotion as Turned,
  type PropTurning,
  type Segment,
  type Sim,
  type Spin,
  type Vec3,
} from '@gojuggle/animator-core'

/**
 * One kind of prop the renderer draws. A new prop is one entry in PROPS:
 * its mesh, and for a prop that is not symmetric (anything but a ball) the
 * spins it can be thrown with and where it balances.
 */
export interface PropKind {
  /**
   * The mesh (cm) in its own frame: its symmetry axis (a club's body, the
   * face of a ring) along +Z, the way it reaches from the hand along +Y
   * (forward from the hand, or up when it points forward), and the point a
   * hand holds at the origin.
   */
  geometry: () => THREE.BufferGeometry
  /**
   * How far a point (cm, in its own frame) is outside its surface, negative
   * inside: what the fingers of a hand holding it close onto.
   */
  surface: (p: THREE.Vector3) => number
  /** How it turns, for a prop that is not symmetric; none for a ball, which is never turned. */
  turning?: PropTurning
  /** Where it balances from the grip (cm), in its own frame: what flies the throw's parabola while it turns. */
  balance?: Vec3
  /**
   * Where a hand holds it (cm, in its own frame) when half a turn lands it
   * the wrong way round: a club by its body, a ring at the far side of its rim.
   */
  otherEnd?: Vec3
  /**
   * How a hand holds it: its fingers closed round a handle (`grip`, a club),
   * or also turned thumb up to close round a band from the side (`side`, a
   * ring). Left out, the palm cups it (a ball).
   */
  hold?: 'grip' | 'side'
}

// The club: kilian-m's parameterized 3D printed club
// (https://github.com/kilian-m/parameterized_club, CC BY-NC-SA 4.0), drawn
// from its parameter table, as a lathe profile with the body's ribs.

/** A club's dimensions (mm), named as in kilian-m's parameter table. */
export interface ClubParams {
  coreLength: number
  topDiameter: number
  centerDiameter: number
  bulkWidth: number
  bodyLengthRatio: number
  bulkHeightRatio: number
  bulkPositionRatio: number
  waveAmplitude: number
  wavesNumber: number
  handleEndDiameter: number
  knobDiameter: number
}

/** The table's "loop" set: the shape of a Henrys Pirouette or Loop. */
export const LOOP_CLUB: ClubParams = {
  coreLength: 500,
  topDiameter: 45,
  centerDiameter: 28,
  bulkWidth: 75,
  bodyLengthRatio: 26 / 50,
  bulkHeightRatio: 0.3,
  bulkPositionRatio: 0.38,
  waveAmplitude: 1.5,
  wavesNumber: 15,
  handleEndDiameter: 20,
  knobDiameter: 35,
}

/** Where the hand holds a club: this far (cm) up from the end of the knob. */
const CLUB_GRIP = 15
/** ... and one caught the wrong way round: this far down from its top. */
const CLUB_TOP_GRIP = 8

const smooth = (t: number) => t * t * (3 - 2 * t)

/**
 * A club's outline, [radius, height] (cm) from the end of the knob to the
 * top: the knob, a handle widening to the body, the body swelling to its
 * bulk (bulkPositionRatio of the body down from the top, bulkHeightRatio of
 * it long) and narrowing to the top's rounded end.
 */
export function clubProfile(p: ClubParams = LOOP_CLUB): [number, number][] {
  const cm = 0.1
  const len = p.coreLength * cm
  const body = len * p.bodyLengthRatio
  const bodyStart = len - body
  const bulkMid = len - body * p.bulkPositionRatio
  const bulkStart = bulkMid - (body * p.bulkHeightRatio) / 2
  const bulkEnd = bulkMid + (body * p.bulkHeightRatio) / 2
  const [knob, handle, center, bulk, top] = [
    p.knobDiameter,
    p.handleEndDiameter,
    p.centerDiameter,
    p.bulkWidth,
    p.topDiameter,
  ].map((d) => (d * cm) / 2)
  const pts: [number, number][] = [
    [0, 0],
    [knob * 0.8, 0.1],
    [knob, 0.6],
    [knob * 0.95, 1.3],
    [handle, 2.2],
    [(handle + center) / 2, (2.2 + bodyStart) / 2],
  ]
  const run = (h0: number, h1: number, r0: number, r1: number, n: number) => {
    for (let i = 0; i <= n; i++)
      pts.push([r0 + (r1 - r0) * smooth(i / n), h0 + ((h1 - h0) * i) / n])
  }
  run(bodyStart, bulkStart, center, bulk, 12)
  pts.push([bulk, bulkEnd])
  run(bulkEnd, len - 0.8, bulk, top, 6)
  pts.push([top * 0.9, len - 0.25], [top * 0.55, len], [0, len])
  return pts
}

/**
 * Where a club balances, up from the end of the knob (cm): the middle of its
 * outline's surface, as if it were a shell of even thickness.
 */
export function clubBalance(profile = clubProfile()): number {
  let area = 0
  let moment = 0
  for (let i = 1; i < profile.length; i++) {
    const [r0, h0] = profile[i - 1]
    const [r1, h1] = profile[i]
    const a = Math.PI * (r0 + r1) * Math.hypot(r1 - r0, h1 - h0)
    area += a
    moment += (a * (h0 + h1)) / 2
  }
  return moment / area
}

/**
 * The material a part of a prop's mesh is drawn in, as its geometry's group
 * index: the prop's own color, or the trim (a club's knob, collar and top).
 */
export const PROP_COLOR = 0
export const PROP_TRIM = 1

/** A club's collar, where the handle meets the body (cm along it, and how far it stands out). */
const COLLAR = { below: 1, above: 0.5, raised: 0.12 }
/** The length of a club's top cap and of its knob (cm). */
const TOP_CAP = 2.5
const KNOB = 2

/** The outline's radius at a height. */
function profileAt(profile: [number, number][], h: number): number {
  const i = profile.findIndex(([, ph]) => ph >= h)
  if (i <= 0) return profile[Math.max(i, 0)][0]
  const [[r0, a], [r1, b]] = [profile[i - 1], profile[i]]
  return r0 + ((r1 - r0) * (h - a)) / (b - a || 1)
}

/** The club's outline between two heights, its ends cut where they fall. */
function profileSpan(
  profile: [number, number][],
  h0: number,
  h1: number,
  raise = 0,
): [number, number][] {
  const at = (h: number): [number, number] => [profileAt(profile, h), h]
  const inside = profile.filter(([, h]) => h > h0 && h < h1)
  const pts = [at(h0), ...inside, at(h1)].map(([r, h]) => [r + raise, h] as [number, number])
  // A collar stands out from the club, so it steps up from it and back down.
  if (!raise) return pts
  return [[pts[0][0] - raise, h0], ...pts, [pts.at(-1)![0] - raise, h1]]
}

/**
 * A club's mesh: the profile turned, its body ribbed, the grip at the origin.
 * Its knob, collar and top are drawn in the trim (group PROP_TRIM), the
 * handle and body in the prop's color.
 */
export function clubGeometry(p: ClubParams = LOOP_CLUB): THREE.BufferGeometry {
  const profile = clubProfile(p)
  const len = p.coreLength * 0.1
  const bodyStart = len * (1 - p.bodyLengthRatio)
  const lathe = (pts: [number, number][]) =>
    new THREE.LatheGeometry(
      pts.map(([r, h]) => new THREE.Vector2(r, h)),
      p.wavesNumber * 4,
    )
  const parts: [THREE.BufferGeometry, number][] = [
    [lathe(profile.filter(([, h]) => h <= KNOB)), PROP_TRIM],
    [lathe(profileSpan(profile, KNOB, bodyStart - COLLAR.below)), PROP_COLOR],
    [
      lathe(
        profileSpan(profile, bodyStart - COLLAR.below, bodyStart + COLLAR.above, COLLAR.raised),
      ),
      PROP_TRIM,
    ],
    [lathe(profileSpan(profile, bodyStart + COLLAR.above, len - TOP_CAP)), PROP_COLOR],
    [lathe([...profileSpan(profile, len - TOP_CAP, len), [0, len]]), PROP_TRIM],
  ]
  const geo = mergeGeometries(
    parts.map(([g]) => g),
    true,
  )
  parts.forEach(([g, material], i) => {
    geo.groups[i].materialIndex = material
    g.dispose()
  })
  const amp = p.waveAmplitude * 0.1
  const pos = geo.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const [x, h, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)]
    const r = Math.hypot(x, z)
    const t = (h - bodyStart) / (len - 1 - bodyStart)
    if (r < 1e-6 || t <= 0 || t >= 1) continue
    const k = 1 + (amp * Math.sin(Math.PI * t) * Math.cos(p.wavesNumber * Math.atan2(z, x))) / r
    pos.setXYZ(i, x * k, h, z * k)
  }
  geo.computeVertexNormals()
  geo.translate(0, -CLUB_GRIP, 0)
  geo.rotateX(Math.PI / 2) // its long axis to +Z
  return geo
}

// Math.hypot is many times slower than the square root.
const hypot = (a: number, b: number) => Math.sqrt(a * a + b * b)

/** A shape turned about +Z from the profile of a club, as `clubGeometry` places it: how far a point is outside it. */
export function clubSurface(p: ClubParams = LOOP_CLUB): PropKind['surface'] {
  const profile = clubProfile(p)
  const len = p.coreLength * 0.1
  // Its radius every quarter of a centimetre, as this is asked many times a frame.
  const steps = len * 4
  const radius = Array.from({ length: steps + 1 }, (_, i) => profileAt(profile, i / 4))
  return ({ x, y, z }) => {
    const h = z + CLUB_GRIP
    const at = Math.min(steps, Math.max(0, h * 4))
    const i = Math.min(Math.floor(at), steps - 1)
    const rise = radius[i + 1] - radius[i]
    const out = hypot(x, y) - radius[i] - rise * (at - i)
    const past = Math.abs(h - len / 2) - len / 2
    if (past > 0) return hypot(Math.max(out, 0), past)
    // Off a slope the nearest point is not straight in.
    return Math.max(out / hypot(1, rise * 4), past)
  }
}

// A ring: a flat band (cm), held at its rim with the rest of it reaching
// forward from the hand (+Y), so the band runs up through the closed fingers.
const RING_OUTER = 16.25
const RING_INNER = 13.75
const RING_THICKNESS = 0.6
const RING_GRIP = (RING_OUTER + RING_INNER) / 2

function ringGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  shape.absarc(0, 0, RING_OUTER, 0, Math.PI * 2, false)
  const hole = new THREE.Path()
  hole.absarc(0, 0, RING_INNER, 0, Math.PI * 2, true)
  shape.holes.push(hole)
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: RING_THICKNESS,
    bevelEnabled: false,
    curveSegments: 64,
  })
  // Its face is the xy plane, so its axis is +Z; the hand holds the rim at the origin.
  geo.translate(0, RING_GRIP, -RING_THICKNESS / 2)
  return geo
}

/** How far a point is outside the ring's band. */
function ringSurface({ x, y, z }: THREE.Vector3): number {
  const across = Math.abs(hypot(x, y - RING_GRIP) - RING_GRIP) - (RING_OUTER - RING_INNER) / 2
  const through = Math.abs(z) - RING_THICKNESS / 2
  return hypot(Math.max(across, 0), Math.max(through, 0)) + Math.min(Math.max(across, through), 0)
}

const BALL_RADIUS = 4.2
const ballSurface = (p: THREE.Vector3) => p.length() - BALL_RADIUS

function teapotGeometry(): THREE.BufferGeometry {
  // A novelty prop. TeapotGeometry stands up in +Y; stand it on +Z.
  const geo = new TeapotGeometry(5.5, 8)
  geo.rotateX(Math.PI / 2)
  geo.center()
  return geo
}

const KINDS = {
  ball: { geometry: () => new THREE.SphereGeometry(BALL_RADIUS, 20, 14), surface: ballSurface },
  ring: {
    geometry: ringGeometry,
    surface: ringSurface,
    turning: PROP_TURNING.ring,
    balance: [0, RING_GRIP, 0],
    otherEnd: [0, 2 * RING_GRIP, 0],
    hold: 'side',
  },
  club: {
    geometry: () => clubGeometry(),
    surface: clubSurface(),
    turning: PROP_TURNING.club,
    balance: [0, 0, clubBalance() - CLUB_GRIP],
    otherEnd: [0, 0, LOOP_CLUB.coreLength * 0.1 - CLUB_TOP_GRIP - CLUB_GRIP],
    hold: 'grip',
  },
  // held as the ball it stands in for
  teapot: { geometry: teapotGeometry, surface: ballSurface, turning: PROP_TURNING.teapot },
} satisfies Record<string, PropKind>

/** Prop shape the renderer draws for a juggling ball. 'teapot' is a novelty prop. */
export type PropType = keyof typeof KINDS

/** Every prop the renderer draws, by type. */
export const PROPS: Record<PropType, PropKind> = KINDS

/** The prop types, in menu order. */
export const PROP_TYPES = Object.keys(PROPS) as PropType[]

/** A prop's kind and how it turns along its track. */
export interface PropMotion extends Turned {
  kind: PropKind
}

/** A prop type's default spin, the first it names; none for a prop that is never turned. */
export function defaultSpin(type: PropType): Spin | undefined {
  const { turning } = PROPS[type]
  return turning && Object.values(turning.spins)[0]
}

/** A prop's motion for a spin along its track, or none for a prop that is never turned. */
export function propMotion(
  type: PropType,
  spin?: Spin,
  segs?: readonly Segment[],
  loop?: Sim['loop'],
  later?: { from: number; spin?: Spin }[],
): PropMotion | null {
  const kind = PROPS[type]
  return kind.turning ? { kind, ...turnedMotion(kind.turning, spin, segs, loop, later) } : null
}

/** Which way a prop posed `q` reaches along its axis from the end it is held by. */
export const reachDir = (q: THREE.Quaternion, end: 0 | 1, out = new THREE.Vector3()) =>
  out.set(0, 0, end ? -1 : 1).applyQuaternion(q)

/** A prop's orientation a fraction u through a flight, into `out`. */
export const flightPose = (m: PropMotion, f: FlightSeg, u: number, out: THREE.Quaternion) =>
  out.fromArray(flightTurn(m, f, u))

const qIn = new THREE.Quaternion()
const qOut = new THREE.Quaternion()
const balance = new THREE.Vector3()
const held = new THREE.Vector3()
const ORIGIN: Vec3 = [0, 0, 0]
/** Where, in its own frame, a prop is held by an end. */
const heldAt = (m: PropMotion, end: 0 | 1) => held.set(...((end && m.kind.otherEnd) || ORIGIN))
const from = new THREE.Vector3()
const to = new THREE.Vector3()

/**
 * Turns and places a prop's mesh, already at its track's point for time tB:
 * in a flight it turns about its balance point, which flies the parabola;
 * held, the hand turns it from the way it was caught to the next release.
 */
export function poseProp(
  mesh: THREE.Object3D,
  seg: Segment | undefined,
  tB: number,
  m: PropMotion,
) {
  const q = mesh.quaternion.fromArray(propTurn(m, seg, tB))
  if (!seg) return
  if (seg.kind === 'flight') {
    const u = segmentU(seg, tB)
    if (!m.kind.balance) return
    balance.set(...m.kind.balance)
    from
      .copy(balance)
      .sub(heldAt(m, heldEnd(m, seg, 0)))
      .applyQuaternion(flightPose(m, seg, 0, qIn))
    to.copy(balance)
      .sub(heldAt(m, heldEnd(m, seg, 1)))
      .applyQuaternion(flightPose(m, seg, 1, qOut))
    mesh.position.add(from.lerp(to, u)).sub(balance.applyQuaternion(q))
    return
  }
  mesh.position.sub(heldAt(m, heldEnd(m, seg)).applyQuaternion(q))
}
