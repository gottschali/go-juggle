import { flightAt, type RawFlight } from './flights'
import { assign } from './hungarian'
import { G } from './tracker'
import type { DetectionFrame, Hand, PoseFrame } from './types'

// What knowing where the juggler's hands and face are adds to the tracking.
// The paper runs pose estimation beside the tracker for display only. Here
// it answers what the balls alone cannot: which hand threw and caught, and
// which ball a hand throws next.

/** How far from the pose's time a frame may be and still use it, seconds. */
const POSE_REACH_SEC = 0.15
/** How long a ball may sit in a hand before it is taken to be gone, seconds. */
const HELD_SEC = 2.5
/** How long after a ball was last seen it may be picked up again as the same ball, seconds. */
const LOST_SEC = 1.5
/** How far a piece first seen in mid air may overlap the flight it carries on, seconds. */
const OVERLAP_SEC = 0.25
/**
 * What it costs a throw to take up a catch made by the other hand, one that
 * could have been either hand's, and one whose hand (or its own) is not
 * known; and to be a ball not seen before. Against the square of the
 * seconds the ball was held.
 */
const WRONG_HAND = 4
/**
 * What it costs a throw to take up a catch by the other hand made a dwell
 * and a beat before it: a 1, the ball handed across.
 */
const HANDOFF = 2
const CLOSE_CALL = 1
const NO_HAND = 1.5
const NEW_BALL = 12
/** The most a ball's time in the hand costs, however long it was. */
const LATE = 6
/** The usual dwell is taken from the shorter dwells: this share of them is at least as long. */
export const USUAL_DWELL_QUANTILE = 0.3
/** The dwell assumed when the clip does not show one, seconds. */
const DWELL_SEC = 0.3
/** Stands for a link that cannot be. */
const NEVER = 1e6

/** The pose nearest in time, if one is near enough. */
export function poseAt(pose: PoseFrame[], t: number): PoseFrame | undefined {
  if (pose.length === 0) return undefined
  let lo = 0
  let hi = pose.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (pose[mid].t < t) lo = mid + 1
    else hi = mid
  }
  const after = pose[lo]
  const before = pose[lo - 1]
  const best = before && t - before.t < after.t - t ? before : after
  return Math.abs(best.t - t) <= POSE_REACH_SEC ? best : undefined
}

type Point = { x: number; y: number }

const between = <T extends Point>(a: T | undefined, b: T | undefined, w: number): T | undefined =>
  a && b ? { ...a, x: a.x + (b.x - a.x) * w, y: a.y + (b.y - a.y) * w } : w < 0.5 ? a : b

/**
 * The pose at each of the given times, in increasing order: on a straight
 * line between the two estimates around it. The pose model is the slowest
 * thing done to a frame and so is run on a few frames a second only; a hand
 * moves evenly enough in between for the rest to be filled in, and what
 * follows then knows the hands to the frame.
 */
export function poseAtTimes(pose: PoseFrame[], times: number[]): PoseFrame[] {
  const out: PoseFrame[] = []
  let k = 0
  for (const t of times) {
    while (k < pose.length && pose[k].t < t) k++
    const after = pose[k]
    const before = pose[k - 1]
    if (before && after && after.t - before.t <= 2 * POSE_REACH_SEC) {
      const w = (t - before.t) / (after.t - before.t)
      const face = before.face && after.face && between(before.face, after.face, w)
      out.push({
        t,
        left: between(before.left, after.left, w),
        right: between(before.right, after.right, w),
        face: face && { ...face, r: before.face!.r + (after.face!.r - before.face!.r) * w },
      })
      continue
    }
    const near = poseAt(pose, t)
    if (near) out.push({ ...near, t })
  }
  return out
}

/**
 * Drops the ball candidates over the juggler's face. A ball passing the
 * face runs into skin of nearly its own colour and its centre cannot be
 * trusted there; the face itself makes candidates too. A flight carries on
 * across the gap by its parabola.
 */
export function maskFace(frames: DetectionFrame[], pose: PoseFrame[]): DetectionFrame[] {
  return frames.map((frame) => {
    const face = poseAt(pose, frame.t)?.face
    if (!face) return frame
    return {
      t: frame.t,
      detections: frame.detections.filter(
        (d) => Math.hypot(d.x - face.x, d.y - face.y) > face.r + (d.r ?? 0),
      ),
    }
  })
}

/**
 * The hand a point is at, at time t: the nearer one, if it is within reach.
 * The margin says how much nearer than the other hand it is, pixels: small
 * when the hands are close together and the choice could go either way.
 */
export function handAt(
  pose: PoseFrame[],
  t: number,
  p: { x: number; y: number },
  reachPx: number,
): { hand: Hand; margin: number } | undefined {
  const at = poseAt(pose, t)
  if (!at) return undefined
  const distance = (hand: Hand) => {
    const h = at[hand]
    return h ? Math.hypot(h.x - p.x, h.y - p.y) : Infinity
  }
  const left = distance('left')
  const right = distance('right')
  if (Math.min(left, right) > reachPx) return undefined
  return { hand: left <= right ? 'left' : 'right', margin: Math.abs(left - right) }
}

/** How far back before a ball was first seen its path is followed to a hand, seconds. */
const BACK_SEC = 0.35

/**
 * Starts a flight at the hand. A ball is often first seen well above the
 * hand that threw it: in front of the body or the face it does not stand
 * out, against the sky it does. The throw is then timed late by as long
 * as the ball took to get there, and looked for at a place no hand is
 * near. Its path says where it came from: followed back, it started where
 * it gets within catching distance of a palm, or level with one.
 */
export function startAtHand(flight: RawFlight, pose: PoseFrame[], catchPx: number): RawFlight {
  /** Whether the ball, on its path, is in a hand or not yet above one at this moment. */
  const atHand = (at: PoseFrame): boolean | undefined => {
    const ball = flightAt(flight, at.t)
    const hands = [at.left, at.right].filter((h) => h !== undefined)
    if (hands.length === 0) return undefined
    const distance = (h: { x: number; y: number }) => Math.hypot(h.x - ball.x, h.y - ball.y)
    const hand = hands.reduce((a, b) => (distance(b) < distance(a) ? b : a))
    // y grows downwards.
    return distance(hand) <= catchPx || ball.y >= hand.y
  }
  // Seen from the hand on: nothing to follow back.
  const now = poseAt(pose, flight.tThrow)
  if (!now || atHand({ ...now, t: flight.tThrow }) !== false) return flight
  for (let k = pose.length - 1; k >= 0; k--) {
    const at = pose[k]
    if (at.t >= flight.tThrow) continue
    if (at.t < flight.tThrow - BACK_SEC) break
    if (!atHand(at)) continue
    const back = at.t - flight.tThrow
    const ball = flightAt(flight, at.t)
    // The same path, told from the earlier moment.
    const a = flight.a + flight.j * back
    const vy = flight.vy + flight.a * back + (flight.j * back * back) / 2
    const gravity = a + (flight.j * (flight.tCatch - at.t)) / 2
    return {
      ...flight,
      tThrow: at.t,
      x0: ball.x,
      y0: ball.y,
      vy,
      a,
      heightM: (Math.max(0, ball.y - flight.apex.y) * G) / gravity,
    }
  }
  return flight
}

/** How long after a ball was last seen its path is followed on to a hand, seconds. */
const AHEAD_SEC = 1.2

/**
 * Ends a flight at the hands. The two motion modes say a ball in the air
 * comes down into a hand, and with the pose it is known where that is: once
 * the ball is no longer seen, its path is over where it gets within
 * catching distance of a palm, or level with one, whatever the detections
 * around the catch made of it. Unless the ball was seen on its path well
 * below the hands: then it was dropped, and the path is kept to where it
 * was last seen.
 */
export function endAtHand(
  flight: RawFlight,
  pose: PoseFrame[],
  catchPx: number,
  dropPx: number,
): RawFlight {
  for (const at of pose) {
    if (at.t <= flight.apex.t) continue
    if (at.t > flight.tLastSeen + AHEAD_SEC) break
    const ball = flightAt(flight, at.t)
    const hands = [at.left, at.right].filter((h) => h !== undefined)
    if (hands.length === 0) continue
    const distance = (h: { x: number; y: number }) => Math.hypot(h.x - ball.x, h.y - ball.y)
    const hand = hands.reduce((a, b) => (distance(b) < distance(a) ? b : a))
    // y grows downwards.
    const below = ball.y - hand.y
    if (at.t < flight.tLastSeen) {
      // Still seen on its path: in the air, or past the hands and falling.
      if (below > dropPx) return { ...flight, dropped: true }
      continue
    }
    // No longer seen: it is in the hand once the path gets to one.
    if (distance(hand) <= catchPx || below > 0) {
      return { ...flight, tCatch: at.t, catchSeen: true }
    }
  }
  return flight
}

/**
 * Whether a flight gets away from the hands at all. A ball carried in a
 * hand, and the hand itself, are blobs that move smoothly and for a moment
 * the way a thrown ball does, but they stay where the hand is; a throw,
 * however low, leaves it. Judged where the ball was seen, and true when
 * the hands are not known there.
 */
export function leavesHand(flight: RawFlight, pose: PoseFrame[], awayPx: number): boolean {
  const until = Math.min(flight.tLastSeen, flight.tCatch)
  for (let k = 0; k <= 10; k++) {
    const t = flight.tThrow + (k / 10) * (until - flight.tThrow)
    const at = poseAt(pose, t)
    const hands = at ? [at.left, at.right].filter((h) => h !== undefined) : []
    if (hands.length === 0) return true
    const ball = flightAt(flight, t)
    if (hands.every((h) => Math.hypot(h.x - ball.x, h.y - ball.y) > awayPx)) return true
  }
  return false
}

/** The hands a flight leaves and lands in, where it does so near one. */
export function flightHands(
  flight: RawFlight,
  pose: PoseFrame[],
  reachPx: number,
): { throwHand?: Hand; catchHand?: Hand; catchMargin?: number } {
  const caught = handAt(pose, flight.tCatch, flightAt(flight, flight.tCatch), reachPx)
  return {
    throwHand: handAt(pose, flight.tThrow, flightAt(flight, flight.tThrow), reachPx)?.hand,
    catchHand: caught?.hand,
    catchMargin: caught?.margin,
  }
}

interface Linkable {
  tThrow: number
  tCatch: number
  throwHand?: Hand
  catchHand?: Hand
  catchMargin?: number
}

/** What it costs to say flight b is flight a's ball thrown again; undefined when it cannot be. */
function linkCost(
  a: Linkable,
  b: Linkable,
  closeCallPx: number,
  dwellSec: number,
  beatSec: number | undefined,
): number | undefined {
  const held = b.tThrow - a.tCatch
  // Two pieces of one flight that broke in the air may overlap: the second
  // is followed back along its own parabola to before the first one ends.
  const midAir = !a.catchHand && !b.throwHand
  if (b.tThrow <= a.tThrow || held < (midAir ? -OVERLAP_SEC : 0)) return undefined
  if (held > (a.catchHand ? HELD_SEC : LOST_SEC)) return undefined
  // How far the time held is from the usual, in units of the usual: a ball
  // thrown after one dwell costs nothing, one that sat out a whole round of
  // its hand costs more than not knowing which hand caught it. Counted in
  // seconds, a hand with one ball too many in it (a piece of a flight
  // taken for a catch) threw every ball a round late for as long as it
  // took the squares of a few tenths to add up. Convex up to the cap, so of
  // two balls in a hand the one caught first leaves first.
  const off = (held - dwellSec) / dwellSec
  const cost = Math.min(off * off, LATE)
  if (!a.catchHand || !b.throwHand) return cost + NO_HAND
  if (a.catchHand === b.throwHand) return cost
  const wrong = cost + ((a.catchMargin ?? 0) < closeCallPx ? CLOSE_CALL : WRONG_HAND)
  if (beatSec === undefined) return wrong
  // Handed across: on the catching hand's next beat to the other hand,
  // which throws it a beat later.
  const late = (held - dwellSec - beatSec) / dwellSec
  return Math.min(wrong, Math.min(late * late, LATE) + HANDOFF)
}

/**
 * The length of a beat from the hands' own rhythm: a hand throws every
 * second beat or less often, so the shorter gaps between one hand's throws
 * are two beats. Undefined where too few throws have a hand.
 */
function handBeat(flights: Linkable[]): number | undefined {
  const gaps: number[] = []
  for (const hand of ['left', 'right'] as const) {
    const times = flights
      .filter((f) => f.throwHand === hand)
      .map((f) => f.tThrow)
      .sort((x, y) => x - y)
    // Gaps under a tenth of a second are one throw seen twice.
    times.slice(1).forEach((t, k) => t - times[k] > 0.1 && gaps.push(t - times[k]))
  }
  if (gaps.length < 6) return undefined
  gaps.sort((x, y) => x - y)
  return gaps[Math.floor(0.3 * gaps.length)] / 2
}

/**
 * Which ball each flight is, from the hands: a hand throws the ball it
 * caught, and when it holds several, the one it has held longest. That is
 * how a ball keeps its identity through the hand, where it is hidden and
 * the tracker's own tracks cannot be trusted.
 *
 * All flights are settled at once: every throw takes up one earlier catch
 * or is a ball not seen before, whichever is cheapest over the whole clip
 * (the Hungarian algorithm, as for the detections). Going through the
 * throws in order and taking what the hand holds at that moment counted a
 * new ball for every slip: a flight that broke in the air into two pieces
 * that overlap, a throw first seen too far above the hand to be given to
 * it, a catch given to the wrong one of two hands close together. Here
 * such a throw still takes the catch that fits it best, and a new ball is
 * only what nothing else explains.
 */
export function ballsByHand(
  flights: Linkable[],
  /** A catch nearer one hand than the other by less than this, pixels, could have been either's. */
  closeCallPx = 0,
): { ball: number[]; balls: number } {
  const n = flights.length
  // The usual dwell: for each throw, the shortest time since a catch by its
  // own hand, and the lower third of those. Not the middle: where balls are
  // held (2s) or handed across (1s), many a hand's last catch before a
  // throw was a beat or two earlier, and in 771, where every ball is handed
  // across once a round, half of them are.
  const shortest = flights.flatMap((b) => {
    if (!b.throwHand) return []
    const held = flights
      .filter((a) => a !== b && a.catchHand === b.throwHand)
      .map((a) => b.tThrow - a.tCatch)
      .filter((sec) => sec > 0 && sec < HELD_SEC)
    return held.length > 0 ? [Math.min(...held)] : []
  })
  shortest.sort((x, y) => x - y)
  const dwellSec =
    shortest.length >= 5
      ? Math.max(0.05, shortest[Math.floor(USUAL_DWELL_QUANTILE * shortest.length)])
      : DWELL_SEC
  const beatSec = handBeat(flights)
  // A row per throw; a column per catch, then one per throw for "a new ball".
  const cost = flights.map((b, j) => [
    ...flights.map(
      (a, i) => (i === j ? undefined : linkCost(a, b, closeCallPx, dwellSec, beatSec)) ?? NEVER,
    ),
    ...flights.map((_, k) => (k === j ? NEW_BALL : NEVER)),
  ])
  const before = assign(cost).map((column) => (column < n ? column : -1))
  const order = flights.map((_, i) => i).sort((a, b) => flights[a].tThrow - flights[b].tThrow)
  const ball = new Array<number>(n).fill(-1)
  let balls = 0
  for (const i of order) ball[i] = before[i] >= 0 ? ball[before[i]] : balls++
  return { ball, balls }
}
