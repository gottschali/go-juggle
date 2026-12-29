import {
  BODY,
  G,
  sampleTrack,
  startClock,
  segmentAt,
  waitingProps,
  type Sim,
  type Vec3,
} from '@gojuggle/animator-core'
import * as THREE from 'three'

// How a run ends: the juggler lets go of everything, it bursts on the floor,
// and the props the run starts with drop into the hands, which hold them as
// at the start. So a film of it goes on into itself. Times are in seconds at
// the pattern's own pace, heights and ways in cm.

/** How far up from the floor a prop's middle is as it bursts. */
const BURST_Z = 7
/** What is let go of is tossed up a little (cm/s), for the hands to get out from under it. */
const TOSS = 170
/** How far above its hand a prop starts to drop: above the picture. */
const DROP_FROM = 260
const DROP_SECONDS = Math.sqrt((2 * DROP_FROM) / G)
/** From the last burst to the first catch, from one catch to the next, and from the last to the end. */
const CATCH_AFTER = 0.85
const CATCH_EVERY = 0.17
const REST_AFTER = 0.55

export interface Ending {
  beat: number
  release: number
  /** Each prop's fall: where from, how fast, and when it bursts; none for one that isn't there. */
  falls: ({ from: Vec3; v: Vec3; bursts: number } | null)[]
  /** When the last has burst: from then on the props are those of the start. */
  empty: number
  /** When each prop of the start is caught; none for one thrown in later. */
  caught: ({ at: number; hand: number } | null)[]
  /** When all is as at the start. */
  over: number
}

/** The ending that begins at sim beat `tB`, a beat taking `beatDur` seconds. */
export function endingOf(sim: Sim, beat: number, beatDur: number): Ending {
  const { start, len } = sim.loop
  const tB = beat < start ? beat : start + ((beat - start) % len)
  const EPS = 0.01
  const falls = sim.ballSegs.map((segs) => {
    if (!segs.length || segs[0].t0 > tB - EPS) return null
    const from = sampleTrack(segs, tB, beatDur)
    const before = sampleTrack(segs, tB - EPS, beatDur)
    const v = from.map((x, k) => (x - before[k]) / (EPS * beatDur)) as Vec3
    const held = segmentAt(segs, tB - EPS)?.kind === 'carry'
    // a hand's own way sideways would fling it off
    const thrown: Vec3 = held ? [0, 0, TOSS] : v
    const bursts =
      (thrown[2] + Math.sqrt(thrown[2] ** 2 + 2 * G * Math.max(0, from[2] - BURST_Z))) / G
    return { from, v: thrown, bursts }
  })
  const empty = Math.max(0, ...falls.map((f) => f?.bursts ?? 0))
  // the bottom of each pile first, the hands taking turns
  const order = waitingProps(sim)
    .map((w, prop) => ({ ...w, prop }))
    .filter((w) => !w.away)
    .sort((a, b) => a.spot[1] - b.spot[1] || a.spot[0] - b.spot[0] || a.hand - b.hand)
  const caught: Ending['caught'] = sim.balls.map(() => null)
  order.forEach(({ prop, hand }, n) => {
    caught[prop] = { at: empty + CATCH_AFTER + n * CATCH_EVERY, hand }
  })
  return {
    beat,
    release: tB,
    falls,
    empty,
    caught,
    over: empty + CATCH_AFTER + Math.max(0, order.length - 1) * CATCH_EVERY + REST_AFTER,
  }
}

/** Where a falling prop is at `t`; none once it has burst. */
export function fallAt(fall: Ending['falls'][number], t: number): Vec3 | null {
  if (!fall || t >= fall.bursts) return null
  const { from, v } = fall
  return [from[0] + v[0] * t, from[1] + v[1] * t, from[2] + v[2] * t - (G * t * t) / 2]
}

/** How far above its place in the hand a prop of the start is at `t`; none before it drops. */
export function dropAt(caught: Ending['caught'][number], t: number): number | null {
  const s = caught ? t - (caught.at - DROP_SECONDS) : -1
  return s < 0 ? null : Math.max(0, DROP_FROM - (G * s * s) / 2)
}

const ease = (t: number, from: number, seconds: number) =>
  THREE.MathUtils.smootherstep(t, from, from + seconds)

/** How far the hands have opened to let go, and how far they are back to catch, both 0 to 1. */
export const openAt = (t: number) => ease(t, 0, 0.32)
export const backAt = (e: Ending, t: number) => ease(t, e.empty - 0.1, 0.55)

/** Where a hand is held while everything falls: out to the side, clear of it. */
const ASIDE = (hand: number): Vec3 => [
  (hand === 0 ? 1 : -1) * (BODY.shoulders[0][0] + 38),
  -15,
  BODY.handHome[0][2] + 14,
]
/** How long after a catch a hand is lowest, and how far down it gives. */
const GIVE_SECONDS = 0.07
const GIVE_CM = 5

/** Where a hand is at `t`, from where it let go to where it is at the start. */
export function palmAt(e: Ending, t: number, hand: number, from: Vec3, home: Vec3): Vec3 {
  const [open, back] = [openAt(t), backAt(e, t)]
  const out = ASIDE(hand).map((a, k) => {
    const p = from[k] + (a - from[k]) * open
    return p + (home[k] - p) * back
  }) as Vec3
  for (const c of e.caught) {
    const s = c && c.hand === hand ? (t - c.at) / GIVE_SECONDS : 0
    if (s > 0) out[2] -= GIVE_CM * s * Math.exp(1 - s) * (1 - ease(t, e.over - 0.25, 0.2))
  }
  return out
}

/** The start's own beat, before anything moves. */
export const restBeat = (sim: Sim) => startClock(sim).beat

const SHARDS = 16
const SHARD_SECONDS = 0.75
/** A number from 0 to 1 that looks random and is the same in every take. */
const dice = (n: number) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453
  return x - Math.floor(x)
}

/** The shards the falling props burst into, for a scene. */
export function shardsFor(e: Ending, colors: string[]) {
  const geometry = new THREE.TetrahedronGeometry(1)
  const material = new THREE.MeshStandardMaterial({ roughness: 0.35, side: THREE.DoubleSide })
  const mesh = new THREE.InstancedMesh(geometry, material, e.falls.length * SHARDS)
  mesh.frustumCulled = false
  const color = new THREE.Color()
  colors.forEach((c, i) => {
    for (let k = 0; k < SHARDS; k++) mesh.setColorAt(i * SHARDS + k, color.set(c))
  })
  const at = new THREE.Object3D()
  return {
    mesh,
    /** Shows them as they are at `t`. */
    show(t: number) {
      e.falls.forEach((fall, i) => {
        const age = fall ? t - fall.bursts : -1
        for (let k = 0; k < SHARDS; k++) {
          const n = i * SHARDS + k
          const [turn, out, up, big] = [0, 1, 2, 3].map((d) => dice(n * 4 + d))
          const gone = age / (SHARD_SECONDS * (0.6 + 0.4 * out))
          if (!fall || age < 0 || gone >= 1) at.scale.setScalar(0)
          else {
            const [x, y] = [
              fall.from[0] + fall.v[0] * fall.bursts,
              fall.from[1] + fall.v[1] * fall.bursts,
            ]
            const way = 2 * Math.PI * turn
            const r = age * (60 + 170 * out)
            const z = BURST_Z + age * (90 + 260 * up) - (G * age * age) / 2
            at.position.set(x + r * Math.cos(way), y + r * Math.sin(way), Math.max(1, z))
            at.rotation.set(age * 14 * (turn + 0.3), age * 11 * (up + 0.3), 6 * big)
            at.scale.setScalar((2.2 + 3.6 * big) * (1 - gone * gone))
          }
          at.updateMatrix()
          mesh.setMatrixAt(n, at.matrix)
        }
      })
      mesh.instanceMatrix.needsUpdate = true
    },
    dispose() {
      mesh.removeFromParent()
      mesh.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
