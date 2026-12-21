import type { Segment } from '@gojuggle/animator-core'
import { Object3D, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { makePropGeometry, poseProp, resolveProp } from './mount'
import type { SpinAxis } from './types'

const flight: Segment = { kind: 'flight', t0: 0, t1: 1, height: 3, p0: [0, 0, 0], p1: [0, 0, 0] }
const carry: Segment = { kind: 'carry', t0: 1, t1: 2, pts: [], flightIn: flight }

function club(axis: SpinAxis, reverse = false) {
  const spin = { axis, reverse }
  return resolveProp(
    { type: 'club', colors: [], overrides: {}, clubSpin: spin, ringSpin: spin },
    { id: 0, orbit: 0 },
  )
}

it.each(['x', 'y', 'z'] as const)(
  'keeps the balance point on the flight path for %s spins',
  (axis) => {
    for (const reverse of [false, true]) {
      const prop = club(axis, reverse)
      const balance = new Vector3(0, 0, 16.5)
      const released = balance.clone().applyQuaternion(prop.pose)
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        const mesh = new Object3D()
        const track = new Vector3(10 * t, 2, 80 * t * (1 - t))
        mesh.position.copy(track)
        poseProp(mesh, flight, t, prop)
        const center = mesh.localToWorld(balance.clone())
        expect(center.distanceTo(track.clone().add(released))).toBeLessThan(1e-9)
        if (t === 0 || t === 1) expect(mesh.position.distanceTo(track)).toBeLessThan(1e-9)
        if (t === 0.5) expect(mesh.position.distanceTo(track)).toBeCloseTo(33)
      }
    }
  },
)

it('keeps the grip in the hand during the catch dip and on track for flats', () => {
  const mesh = new Object3D()
  poseProp(mesh, carry, 1.25, club('x'))
  expect(mesh.position.length()).toBe(0)
  poseProp(mesh, flight, 0.5, club('none'))
  expect(mesh.position.length()).toBe(0)
})

it('keeps a 1 just above horizontal without shifting the grip', () => {
  const one = { ...flight, height: 1, t0: 2, t1: 3 }
  const before = { ...carry, flightOut: one }
  const after = { ...carry, flightIn: one, t0: 3, t1: 4 }
  const prop = club('x')
  const direction = (seg: Segment, t: number) => {
    const mesh = new Object3D()
    poseProp(mesh, seg, t, prop)
    expect(mesh.position.length()).toBeCloseTo(0)
    return new Vector3(0, 0, 1).applyQuaternion(mesh.quaternion)
  }
  const transfer = direction(one, 2.5)
  expect(transfer.y).toBeGreaterThan(0.95)
  expect(transfer.z).toBeGreaterThan(0)
  expect(transfer.z).toBeLessThan(0.25)
  expect(direction(before, 1).z).toBeCloseTo(0)
  expect(direction(before, 2).distanceTo(transfer)).toBeLessThan(1e-9)
  expect(direction(after, 3).distanceTo(transfer)).toBeLessThan(1e-9)
  expect(direction(after, 4).z).toBeCloseTo(0)
})

it('places the long bulb end above the grip in the rest mesh', () => {
  const geometry = makePropGeometry('club')
  geometry.computeBoundingBox()
  expect(geometry.boundingBox!.min.z).toBeCloseTo(-12)
  expect(geometry.boundingBox!.max.z).toBeCloseTo(36)
  geometry.dispose()
})

it('catches a 4 pointing forward, follows through downwards and recovers for release', () => {
  const four = { ...flight, height: 4 }
  const dwell = { ...carry, flightIn: four, flightOut: { ...four, t0: 2, t1: 3 } }
  const pitch = (seg: Segment, t: number) => {
    const mesh = new Object3D()
    poseProp(mesh, seg, t, club('x'))
    const bulb = new Vector3(0, 0, 1).applyQuaternion(mesh.quaternion)
    return (Math.atan2(bulb.z, bulb.y) * 180) / Math.PI
  }
  expect(pitch(four, 0.99)).toBeGreaterThan(0)
  expect(pitch(four, 1)).toBeCloseTo(0)
  expect(pitch(dwell, 1)).toBeCloseTo(0)
  expect(pitch(dwell, 1.01)).toBeLessThan(0)
  expect(pitch(dwell, 1 + 1 / 3)).toBeCloseTo(-45)
  expect(pitch(dwell, 2)).toBeCloseTo(pitch(dwell.flightOut, 2))
})
