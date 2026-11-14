import { flightAt, type RawFlight } from './flights'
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
    if (at.t <= flight.apex.t || at.t > flight.tCatch) continue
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

/**
 * Which ball each flight is, from the hands: a hand throws the ball it
 * caught, and when it holds several, the one it has held longest. That is
 * how a ball keeps its identity through the hand, where it is hidden and
 * the tracker's own tracks cannot be trusted.
 *
 * A throw from a hand that holds nothing is a ball not seen before, unless
 * one went missing just now (its catch was not seen, or was not at a hand):
 * then it is that ball again. Or unless the other hand holds more than it
 * can have caught: with the hands close together a catch is easily given
 * to the wrong one, and the ball whose catch was the closest call is taken
 * back.
 */
export function ballsByHand(
  flights: {
    tThrow: number
    tCatch: number
    throwHand?: Hand
    catchHand?: Hand
    catchMargin?: number
  }[],
  /** A catch nearer one hand than the other by less than this, pixels, could have been either's. */
  closeCallPx = 0,
): { ball: number[]; balls: number } {
  const steps = flights
    .flatMap((f, i) => [
      { t: f.tThrow, i, thrown: true },
      { t: f.tCatch, i, thrown: false },
    ])
    .sort((a, b) => a.t - b.t || Number(a.thrown) - Number(b.thrown))
  const held: Record<Hand, { ball: number; t: number; margin: number }[]> = { left: [], right: [] }
  let lost: { ball: number; t: number }[] = []
  const ball = new Array<number>(flights.length).fill(-1)
  let balls = 0
  for (const { t, i, thrown } of steps) {
    const flight = flights[i]
    if (!thrown) {
      const entry = { ball: ball[i], t, margin: flight.catchMargin ?? 0 }
      if (flight.catchHand) held[flight.catchHand].push(entry)
      else lost.push(entry)
      continue
    }
    let found: number | undefined
    if (flight.throwHand) {
      const queue = held[flight.throwHand]
      // What has sat in the hand for too long was never really there.
      while (queue.length > 0 && t - queue[0].t > HELD_SEC) queue.shift()
      found = queue.shift()?.ball
      if (found === undefined) {
        const other = held[flight.throwHand === 'left' ? 'right' : 'left']
        while (other.length > 0 && t - other[0].t > HELD_SEC) other.shift()
        const doubtful = other.reduce<(typeof other)[number] | undefined>(
          (a, b) => (!a || b.margin < a.margin ? b : a),
          undefined,
        )
        if (doubtful && (other.length > 1 || doubtful.margin < closeCallPx)) {
          other.splice(other.indexOf(doubtful), 1)
          found = doubtful.ball
        }
      }
    }
    if (found === undefined) {
      lost = lost.filter((l) => t - l.t <= LOST_SEC)
      found = lost.pop()?.ball
    }
    ball[i] = found ?? balls++
  }
  return { ball, balls }
}
