import type { CarrySeg, FlightSeg, Segment } from '@gojuggle/animator-core'
import { Object3D, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import {
  clubBalance,
  clubProfile,
  poseProp,
  PROPS,
  propMotion,
  spinTurns,
  type PropType,
} from './props'
import type { Spin } from './types'

const flight = (height = 3, hand = 0): FlightSeg => ({
  kind: 'flight',
  t0: 0,
  t1: 1,
  height,
  hand,
  p0: [0, 0, 0],
  p1: [0, 0, 0],
})

/** Where the prop's symmetry axis (a club's body) points at time t of seg. */
function pointing(type: PropType, spin: Spin, seg: Segment, t: number) {
  const mesh = new Object3D()
  poseProp(mesh, seg, t, propMotion(type, spin)!)
  return new Vector3(0, 0, 1).applyQuaternion(mesh.quaternion)
}

const club = (spin: Spin, seg: Segment, t: number) => pointing('club', spin, seg, t)
const NORMAL: Spin = { orient: '+z', axis: 'x' }

describe('spins', () => {
  it('turns a normal club spin with its top toward the juggler', () => {
    // scene: z up, y forward; the body goes up from forward, then back
    const early = club(NORMAL, flight(), 0.1)
    expect(early.y).toBeGreaterThan(0)
    expect(early.z).toBeGreaterThan(0)
    expect(club(NORMAL, flight(), 0.5).y).toBeCloseTo(-1)
    const reverse = club({ ...NORMAL, reverse: true }, flight(), 0.1)
    expect(reverse.z).toBeLessThan(0)
  })

  it('turns an overhead the way a reverse spin does, from pointing back', () => {
    const overhead: Spin = { orient: '-z', axis: 'x' }
    expect(club(overhead, flight(), 0).y).toBeCloseTo(-1)
    expect(club(overhead, flight(), 0.1).z).toBeGreaterThan(0)
  })

  it('mirrors a helicopter between the hands', () => {
    const heli: Spin = { orient: '+x', axis: 'y' }
    expect(club(heli, flight(3, 0), 0).x).toBeCloseTo(1)
    expect(club(heli, flight(3, 1), 0).x).toBeCloseTo(-1)
    // the inner side (the handle) turns toward the juggler, so both bodies swing forward
    expect(club(heli, flight(3, 0), 0.1).y).toBeGreaterThan(0)
    expect(club(heli, flight(3, 1), 0.1).y).toBeGreaterThan(0)
  })

  it('throws a club flat pointing forward without turning', () => {
    for (const t of [0, 0.3, 0.7]) expect(club({ orient: '+z' }, flight(), t).y).toBeCloseTo(1)
  })

  it('lies a pancake ring flat and flips it about the left-right axis', () => {
    const pancake = PROPS.ring.spins!.pancake
    expect(pointing('ring', pancake, flight(), 0).z).toBeCloseTo(1)
    expect(pointing('ring', pancake, flight(), 0.25).x).toBeCloseTo(0)
    expect(pointing('ring', pancake, flight(), 0.25).y).toBeCloseTo(-1)
  })

  it('holds a ring at its back edge, the rest reaching forward', () => {
    const mesh = new Object3D()
    poseProp(mesh, flight(), 0, propMotion('ring')!)
    const centre = new Vector3(...PROPS.ring.balance!).applyQuaternion(mesh.quaternion)
    expect(centre.y).toBeCloseTo(15)
    expect(centre.z).toBeCloseTo(0)
  })

  it('counts turns from the height, or as set, and none below a 2', () => {
    expect([1, 2, 3, 4, 5, 7].map((h) => spinTurns(NORMAL, h))).toEqual([0, 0, 1, 1, 2, 3])
    expect(spinTurns({ ...NORMAL, turns: 2 }, 4)).toBe(2)
    expect(spinTurns({ ...NORMAL, turns: 2 }, 1)).toBe(0)
    expect(spinTurns({ orient: '+z' }, 5)).toBe(0)
  })

  it('lands a half spin pointing back', () => {
    expect(club({ ...NORMAL, turns: 0.5 }, flight(), 1).y).toBeCloseTo(-1)
  })

  it('leaves a ball unturned', () => {
    expect(propMotion('ball')).toBeNull()
  })
})

describe('flight path', () => {
  it.each(['x', 'y', 'z'] as const)(
    'keeps the balance point on the parabola for %s spins',
    (axis) => {
      for (const turns of [1, 0.5]) {
        const motion = propMotion('club', { orient: '+z', axis, turns })!
        const balance = new Vector3(...PROPS.club.balance!)
        const grip = (t: number) => {
          const mesh = new Object3D()
          mesh.position.set(10 * t, 2, 80 * t * (1 - t))
          poseProp(mesh, flight(), t, motion)
          return mesh
        }
        const start = grip(0)
        const end = grip(1)
        const centre = (t: number) => grip(t).localToWorld(balance.clone())
        // the grip leaves and lands on the track; in between the balance point
        // flies the parabola, shifted evenly from its release to its catch
        expect(start.position.distanceTo(new Vector3(0, 2, 0))).toBeLessThan(1e-9)
        expect(end.position.distanceTo(new Vector3(10, 2, 0))).toBeLessThan(1e-9)
        const offset0 = centre(0).sub(new Vector3(0, 2, 0))
        const offset1 = centre(1).sub(new Vector3(10, 2, 0))
        const mid = centre(0.5).sub(new Vector3(5, 2, 20))
        expect(mid.distanceTo(offset0.lerp(offset1, 0.5))).toBeLessThan(1e-9)
      }
    },
  )
})

describe('holding', () => {
  const four = flight(4, 1)
  const out = { ...flight(4, 0), t0: 2, t1: 3 }
  const dwell: CarrySeg = {
    kind: 'carry',
    t0: 1,
    t1: 2,
    pts: [],
    hand: 0,
    flightIn: four,
    flightOut: out,
  }
  const pitch = (seg: Segment, t: number) => {
    const v = club(NORMAL, seg, t)
    return (Math.atan2(v.z, v.y) * 180) / Math.PI
  }

  it('catches pointing forward, drops the body and swings it up for the release', () => {
    expect(pitch(four, 0.99)).toBeLessThan(0)
    expect(pitch(dwell, 1)).toBeCloseTo(0)
    expect(pitch(dwell, 1 + 1 / 3)).toBeCloseTo(-54)
    expect(pitch(dwell, 2)).toBeCloseTo(pitch(out, 2))
  })

  it('drops the body after a reverse spin as well', () => {
    const v = club({ ...NORMAL, reverse: true }, dwell, 1 + 1 / 3)
    expect(v.z).toBeCloseTo(-Math.sin(Math.PI * 0.3))
  })

  it('turns a helicopter caught from the other hand out to the throwing side', () => {
    const heli: Spin = { orient: '+x', axis: 'y' }
    const caught = { ...dwell, hand: 1, flightIn: flight(3, 0), flightOut: { ...out, hand: 1 } }
    expect(club(heli, caught, 1).x).toBeCloseTo(1)
    expect(club(heli, caught, 2).x).toBeCloseTo(-1)
  })

  it('keeps a basic ring upright through a hold from the other hand', () => {
    // thrown by the left hand facing out to the left, released by the right facing right:
    // the same ring, so it stays on its edge and never lies flat
    const caught: CarrySeg = { ...dwell, flightIn: flight(3, 1) }
    for (const t of [1, 1.25, 1.5, 1.75, 2]) {
      expect(Math.abs(pointing('ring', { orient: '+x' }, caught, t).x)).toBeCloseTo(1)
    }
  })

  it('keeps a 1 just above horizontal', () => {
    const one = flight(1)
    expect(pitch(one, 0.5)).toBeCloseTo(10)
  })
})

describe('club', () => {
  it('is half a metre long and widest near the top', () => {
    const profile = clubProfile()
    expect(profile.at(-1)![1]).toBe(50)
    const [r, h] = profile.reduce((a, b) => (b[0] > a[0] ? b : a))
    expect(r).toBeCloseTo(3.75)
    expect(h).toBeGreaterThan(35)
    expect(clubBalance()).toBeGreaterThan(25)
    expect(clubBalance()).toBeLessThan(40)
  })

  it('holds the grip at the origin with the body up +Z', () => {
    const geo = PROPS.club.geometry()
    geo.computeBoundingBox()
    expect(geo.boundingBox!.min.z).toBeCloseTo(-12)
    expect(geo.boundingBox!.max.z).toBeCloseTo(38)
    // knob, handle, collar, body, top: the ends and the collar in the trim
    expect(geo.groups.map((g) => g.materialIndex)).toEqual([1, 0, 1, 0, 1])
    geo.dispose()
  })
})
