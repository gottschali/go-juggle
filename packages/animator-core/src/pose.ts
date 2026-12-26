/**
 * How a hand is held when it catches or throws. The animator moves a hand
 * along a path; the pose is what the hand itself does on it.
 */
export type HandStyle = 'normal' | 'claw' | 'penguin' | 'inverted'

export const HAND_STYLES: readonly HandStyle[] = ['normal', 'claw', 'penguin', 'inverted']

/**
 * The hand at one moment, relative to the forearm.
 * - `twist`: turns of the forearm about its own axis from the usual palm-up
 *   hold. 0.5 is palm down; 1 is a full turn, which looks like the usual
 *   hold again but takes the arm through the twist to get there. A forearm
 *   turns about three quarters of a turn from palm up at most (a penguin
 *   catch), which is why no style asks for more.
 * - `curl`: how far the fingers are bent, 0 straight, 1 closed around a prop.
 */
export interface HandPose {
  twist: number
  curl: number
}

export const NEUTRAL_POSE: HandPose = { twist: 0, curl: 0 }

/**
 * The pose of the hand at the instant of a catch or a throw in each style:
 * a claw opens to the floor and closes over the prop from above, a penguin
 * has the forearm turned three quarters of a circle.
 */
export const HAND_POSES: Record<HandStyle, HandPose> = {
  normal: NEUTRAL_POSE,
  // open to the floor with the fingers half bent, ready to grab down
  claw: { twist: 0.5, curl: 0.35 },
  penguin: { twist: 0.75, curl: 0 },
  // open to the side with the palm toward the middle and the thumb up, as a
  // hand held up at the shoulder: the usual palm-up turned back by the 70 degrees
  // that tip the palm from up to inward (see skeleton.ts' PALM_TILT)
  inverted: { twist: 0.19, curl: 0.2 },
}

/**
 * How far the fingers close around a prop the hand holds: a cup for a
 * normal hold, a full grip for a claw.
 */
export const HAND_GRIP: Record<HandStyle, number> = {
  normal: 0.55,
  claw: 1,
  penguin: 0.55,
  inverted: 0.55,
}

export const smooth = (a: number, b: number, u: number) => {
  const x = Math.min(1, Math.max(0, (u - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

/**
 * The pose `u` (0-1) of the way from one instant to the next. The forearm
 * turns the whole way, easing in and out; the fingers wait and close or
 * open in the last third, as a hand does when it is about to catch or let
 * go.
 */
export function blendPose(from: HandPose, to: HandPose, u: number): HandPose {
  const turn = smooth(0, 1, u)
  const fingers = smooth(0.65, 1, u)
  return {
    twist: from.twist + (to.twist - from.twist) * turn,
    curl: from.curl + (to.curl - from.curl) * fingers,
  }
}

/**
 * How closed the fingers are holding a prop, `u` (0-1) of the way through
 * the hold: they close round it just after the catch and open just before
 * the throw, each over `edge` of the hold.
 */
export const gripAt = (grip: number, u: number, edge = 0.25) =>
  grip * smooth(0, edge, u) * (1 - smooth(1 - edge, 1, u))
