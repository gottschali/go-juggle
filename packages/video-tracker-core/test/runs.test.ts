import { describe, expect, it } from 'vitest'
import { aboveHead, findRuns, motionFrame, toGray, type MotionFrame, type PoseFrame } from '../src'

const WIDTH = 40
const HEIGHT = 80
/** The juggler's face: nose at (20, 50), ears 4 px apart. */
const FACE = { x: 20, y: 50, r: 2 }

/** A frame in which the given pixels changed, and nothing else. */
function moved(t: number, pixels: [number, number][]): MotionFrame {
  const before = new Uint8Array(WIDTH * HEIGHT)
  const after = new Uint8Array(before)
  for (const [x, y] of pixels) after[y * WIDTH + x] = 200
  return motionFrame(before, after, WIDTH, HEIGHT, t)
}

/** Ten frames a second for `seconds`, each made by `at(t)`. */
function clip(seconds: number, at: (t: number) => [number, number][]): MotionFrame[] {
  return Array.from({ length: seconds * 10 }, (_, k) => moved(k / 10, at(k / 10)))
}

/** The face once a second. */
const faces = (seconds: number): PoseFrame[] =>
  Array.from({ length: seconds }, (_, t) => ({ t, face: FACE }))

/** A ball high above the head, and the arms moving at the chest. */
const juggling = (): [number, number][] => [
  [18, 20],
  [15, 60],
  [25, 60],
]
/** A body moving, head to feet, with nothing above it. */
const walking = (): [number, number][] =>
  Array.from({ length: 40 }, (_, k) => [15 + (k % 10), 45 + k] as [number, number])

describe('motionFrame', () => {
  it('keeps the highest changed row of each column, and how much changed', () => {
    const frame = moved(0, [
      [3, 10],
      [3, 40],
      [7, 70],
    ])
    expect(frame.top[3]).toBe(10)
    expect(frame.top[7]).toBe(70)
    expect(frame.top[0]).toBe(HEIGHT)
    expect(frame.changed).toBeCloseTo(3 / (WIDTH * HEIGHT))
  })
})

describe('toGray', () => {
  it('weighs green twice', () => {
    expect([...toGray([100, 100, 100, 255, 0, 200, 0, 255])]).toEqual([100, 100])
  })
})

describe('aboveHead', () => {
  it('sees a ball above the head, not the head or the hands', () => {
    expect(aboveHead(moved(0, [[18, 20]]), FACE)).toBe(true)
    // The top of the head and the hair: within 3.5 face radii of the nose.
    expect(aboveHead(moved(0, [[20, 45]]), FACE)).toBe(false)
    expect(aboveHead(moved(0, [[15, 60]]), FACE)).toBe(false)
  })

  it('does not look far to the side', () => {
    expect(aboveHead(moved(0, [[2, 20]]), FACE)).toBe(false)
  })

  it('takes a head seen in two places to be anywhere between them', () => {
    const bent = { ...FACE, y: 70 }
    const hair = moved(0, [[20, 45]])
    expect(aboveHead(hair, bent)).toBe(true)
    expect(aboveHead(hair, bent, FACE)).toBe(false)
    expect(aboveHead(moved(0, [[18, 20]]), bent, FACE)).toBe(true)
  })

  it('ignores a frame in which the camera moved', () => {
    const everything = Array.from(
      { length: WIDTH * HEIGHT },
      (_, i) => [i % WIDTH, Math.floor(i / WIDTH)] as [number, number],
    )
    expect(aboveHead(moved(0, everything), FACE)).toBe(false)
  })
})

describe('findRuns', () => {
  it('finds the juggling between walking, to about a second', () => {
    // Walking 0 to 5 s, juggling 5 to 15 s, walking 15 to 20 s, juggling 20 to 30 s.
    const frames = clip(30, (t) => ((t >= 5 && t < 15) || t >= 20 ? juggling() : walking()))
    const runs = findRuns(frames, faces(30))
    expect(runs).toHaveLength(2)
    expect(runs[0].start).toBeCloseTo(5, 0)
    expect(runs[0].end).toBeCloseTo(15, 0)
    expect(runs[1].start).toBeCloseTo(20, 0)
    expect(runs[1].end).toBeCloseTo(30, 0)
  })

  it('keeps a run whole through a moment with no ball in the air', () => {
    const frames = clip(10, (t) => (t >= 4 && t < 4.4 ? [] : juggling()))
    expect(findRuns(frames, faces(10))).toHaveLength(1)
  })

  it('drops a toss too short to be a run', () => {
    const frames = clip(10, (t) => (t >= 4 && t < 5 ? juggling() : []))
    expect(findRuns(frames, faces(10))).toHaveLength(0)
  })

  it('finds a short attempt when asked for those too', () => {
    const frames = clip(10, (t) => (t >= 4 && t < 5.6 ? juggling() : []))
    expect(findRuns(frames, faces(10))).toHaveLength(0)
    const [attempt] = findRuns(frames, faces(10), 1)
    expect(attempt.end).toBeCloseTo(5.6, 0)
  })

  it('does not take the hair of a turned head for balls', () => {
    // The head moves the whole time. From 12 to 18 s it is seen from the side, ear on ear.
    const frames = clip(30, (t) => (t < 10 || t >= 20 ? juggling() : [...walking(), [20, 45]]))
    const seen = faces(30).map(({ t }) => ({
      t,
      face: { ...FACE, r: t >= 12 && t < 18 ? 0.2 : 2 },
    }))
    expect(findRuns(frames, seen)).toHaveLength(2)
  })

  it('keeps two runs apart that a second and a half lies between', () => {
    const frames = clip(20, (t) => (t >= 9 && t < 10.5 ? walking() : juggling()))
    const runs = findRuns(frames, faces(20))
    expect(runs).toHaveLength(2)
    expect(runs[0].end).toBeCloseTo(9, 0)
    expect(runs[1].start).toBeCloseTo(10.5, 0)
  })

  it('keeps a run that lasts the whole video inside it', () => {
    // 25 frames a second, of which every third is read.
    const frames = Array.from({ length: 80 }, (_, k) => moved((k + 1) * 0.12, juggling()))
    const [run] = findRuns(frames, faces(10))
    expect(run.start).toBeGreaterThanOrEqual(0)
    expect(run.start).toBeCloseTo(0, 1)
    expect(run.end).toBe(frames[79].t)
  })

  it('finds nothing while no face is seen', () => {
    expect(findRuns(clip(10, juggling), [])).toHaveLength(0)
  })
})
