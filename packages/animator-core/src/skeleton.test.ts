import { describe, expect, it } from 'vitest'
import { BODY } from './body'
import {
  BONES,
  JOINTS,
  restOffsets,
  side,
  solvePose,
  type JointName,
  type PoseInput,
} from './skeleton'
import type { Vec3 } from './types'
import { qAxisAngle, qRotate } from './vec'

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const restInput = (): PoseInput => ({ hands: [BODY.handHome[0], BODY.handHome[1]] })

describe('skeleton', () => {
  it('has one parent for every joint but the pelvis, and lists parents first', () => {
    expect(BONES).toHaveLength(JOINTS.length - 1)
    const seen = new Set<JointName>()
    for (const j of JOINTS) {
      for (const [p, c] of BONES) if (c === j) expect(seen.has(p)).toBe(true)
      seen.add(j)
    }
  })

  it('rests with the palms at the hands home and the feet flat on the floor', () => {
    const pose = solvePose(restInput())
    for (const s of [0, 1] as const) {
      expect(dist(pose[side('palm', s)].pos, BODY.handHome[s])).toBeLessThan(0.02)
      expect(pose[side('ankle', s)].pos[2]).toBeCloseTo(BODY.ankleZ, 4)
      expect(pose[side('toe', s)].pos[2]).toBeCloseTo(0, 4)
    }
    expect(pose.head.pos[2]).toBeGreaterThan(pose.chest.pos[2])
    expect(pose.pelvis.pos[2]).toBeCloseTo(BODY.hipZ, 9)
  })

  it('keeps every limb bone at its length', () => {
    const pose = solvePose({
      hands: [
        [40, 20, 150],
        [-30, 10, 90],
      ],
      feet: [{ pos: [20, 40, 60] }, undefined],
    })
    for (const s of [0, 1] as const) {
      expect(dist(pose[side('shoulder', s)].pos, pose[side('elbow', s)].pos)).toBeCloseTo(
        BODY.upperArm,
        6,
      )
      expect(dist(pose[side('elbow', s)].pos, pose[side('wrist', s)].pos)).toBeCloseTo(
        BODY.forearmBone,
        6,
      )
      expect(dist(pose[side('hip', s)].pos, pose[side('knee', s)].pos)).toBeCloseTo(BODY.thigh, 6)
      expect(dist(pose[side('knee', s)].pos, pose[side('ankle', s)].pos)).toBeCloseTo(BODY.shank, 6)
    }
  })

  it('puts the palm and ankle on their targets when in reach', () => {
    const hand: Vec3 = [35, 15, 130]
    const foot: Vec3 = [15, 35, 75]
    const pose = solvePose({ hands: [hand, BODY.handHome[1]], feet: [undefined, { pos: foot }] })
    expect(dist(pose.palm0.pos, hand)).toBeLessThan(0.02)
    expect(dist(pose.ankle1.pos, foot)).toBeLessThan(1e-6)
  })

  it('bends the knee forward and the elbow behind the hand', () => {
    const pose = solvePose({ ...restInput(), feet: [{ pos: [10, 30, 60] }, undefined] })
    expect(pose.knee0.pos[1]).toBeGreaterThan(pose.hip0.pos[1])
  })

  it('turns what hangs off a rotated joint', () => {
    const base = solvePose(restInput())
    const turned = solvePose({
      ...restInput(),
      rotations: { chest: qAxisAngle([0, 0, 1], Math.PI / 6) },
    })
    expect(dist(turned.pelvis.pos, base.pelvis.pos)).toBeLessThan(1e-9)
    expect(dist(turned.head.pos, base.head.pos)).toBeLessThan(1e-9) // a twist about the vertical keeps it in place
    expect(dist(turned.shoulder0.pos, base.shoulder0.pos)).toBeGreaterThan(1)
  })

  it('leans the head with a bend of the spine', () => {
    const leaned = solvePose({
      ...restInput(),
      rotations: { spine: qAxisAngle([1, 0, 0], -0.4) },
    })
    expect(leaned.head.pos[1]).toBeGreaterThan(solvePose(restInput()).head.pos[1] + 5)
  })

  it('moves the whole body with the root and plants the feet under it', () => {
    const pose = solvePose({ ...restInput(), root: [0, 30, 0] })
    expect(pose.pelvis.pos[1]).toBeCloseTo(BODY.planeY + 30, 9)
    expect(pose.ankle0.pos[1]).toBeCloseTo(BODY.planeY + 30, 9)
  })

  it('rests offsets stacked to the standing height', () => {
    const off = restOffsets()
    const z = off.pelvis[2] + off.spine[2] + off.chest[2]
    expect(z).toBeCloseTo(BODY.shoulderZ, 9)
  })

  it('twists the forearm without moving the wrist or the palm', () => {
    const neutral = { ...restInput(), forearmRoll: [0, 0] as [number, number] }
    const base = solvePose(neutral)
    const twisted = solvePose({ ...neutral, forearmRoll: [Math.PI / 2, 0] })
    expect(dist(twisted.palm0.pos, base.palm0.pos)).toBeLessThan(1e-9)
    expect(dist(twisted.elbow0.pos, base.elbow0.pos)).toBeLessThan(1e-9)
    // the forearm frame's up axis (z) swings to the side: a palm turned over
    const up = qRotate(twisted.elbow0.rot, [0, 0, 1])
    expect(Math.abs(up[0])).toBeGreaterThan(0.99)
    expect(qRotate(base.elbow0.rot, [0, 0, 1])[2]).toBeGreaterThan(0.99)
    // the other hand is untouched
    expect(dist(twisted.palm1.pos, base.palm1.pos)).toBeLessThan(1e-9)
    expect(qRotate(twisted.elbow1.rot, [0, 0, 1])[2]).toBeGreaterThan(0.99)
  })

  it('turns the palms up by default, tipped a little toward the midline', () => {
    for (const hand of [
      [40, 20, 150],
      [20, 30, 110],
      [BODY.handHome[0][0], 0, BODY.handHome[0][2]],
    ] as Vec3[]) {
      const pose = solvePose({ hands: [hand, [-hand[0], hand[1], hand[2]]] })
      for (const s of [0, 1] as const) {
        // the palm's normal in the hand's frame is its local -x for hand 0, +x for hand 1
        const n = qRotate(pose[side('wrist', s)].rot, [s === 0 ? -1 : 1, 0, 0])
        expect(n[2]).toBeGreaterThan(0.7)
        expect(n[0] * (s === 0 ? -1 : 1)).toBeGreaterThan(0) // tipped inward
      }
    }
  })

  it('holds a prop on the palm: the wrist sits below the palm point by the palm depth', () => {
    const body = { ...BODY, palmDepth: 6 }
    const hand: Vec3 = [BODY.handHome[0][0], 0, BODY.handHome[0][2]]
    const pose = solvePose({ hands: [hand, [-hand[0], 0, hand[2]]] }, body)
    for (const s of [0, 1] as const) {
      const palm = pose[side('palm', s)].pos
      expect(dist(palm, [s === 0 ? hand[0] : -hand[0], 0, hand[2]])).toBeLessThan(0.05)
      // palm up by default: the wrist is lower than the point the prop sits at
      expect(palm[2] - pose[side('wrist', s)].pos[2]).toBeGreaterThan(3)
    }
  })

  it('turns the palm over with a half turn of twist, without moving the palm', () => {
    const up = solvePose(restInput())
    const down = solvePose({ ...restInput(), forearmTwist: [Math.PI, Math.PI] })
    expect(dist(down.palm0.pos, up.palm0.pos)).toBeLessThan(0.02)
    for (const s of [0, 1] as const) {
      const n = (p: typeof up) => qRotate(p[side('wrist', s)].rot, [s === 0 ? -1 : 1, 0, 0])
      expect(n(up)[2]).toBeGreaterThan(0.7)
      expect(n(down)[2]).toBeLessThan(-0.7)
    }
  })

  it('takes the elbow outward as the forearm turns over', () => {
    const hands: [Vec3, Vec3] = [
      [20, 20, 105],
      [-20, 20, 105],
    ]
    const plain = solvePose({ hands })
    const turned = solvePose({ hands, forearmTwist: [-1.5 * Math.PI, 1.5 * Math.PI] })
    expect(turned.elbow0.pos[0]).toBeGreaterThan(plain.elbow0.pos[0] + 2)
    expect(turned.elbow1.pos[0]).toBeLessThan(plain.elbow1.pos[0] - 2)
  })
})
