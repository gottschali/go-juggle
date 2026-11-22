// ---------------------------------------------------------------------------
// Video ball tracker: types and configuration
//
// The tracker knows nothing about video, canvases or detectors. It consumes
// what a detector found in each frame (ball candidates in pixel coordinates,
// y pointing down) and gives back tracks, flights and throw and catch
// events. That keeps it deterministic, replayable from recorded detections,
// and testable against synthetic ones.
//
// The method follows Cozens and Godsill, "Bimodal Multi-Object Localisation,
// Siteswap Inference, and Analysis for Competitive Juggling" (FUSION 2024):
// a two-mode (airborne / in hand) IMM Kalman filter per ball, with gravity
// as seen by the camera as a state. Where this departs from the paper the
// code says so.
// ---------------------------------------------------------------------------

/** One ball candidate in one frame. */
export interface Detection {
  /** Centre, pixels. y grows downwards, as in an image. */
  x: number
  y: number
  /** Radius in pixels, when the detector measures one. Seeds the scale. */
  r?: number
  /** Mean colour as [red, green, blue], 0 to 255, when the detector measures one. */
  color?: [number, number, number]
}

/** What the detector found in one frame. Frames must arrive in increasing t. */
export interface DetectionFrame {
  /** Presentation time, seconds. Frames need not be evenly spaced. */
  t: number
  detections: Detection[]
}

export interface TrackerConfig {
  /**
   * Gravity as the camera sees it, pixels/s^2: the prior mean. It also sets
   * the scale (pixels per metre = gravityPx / 9.81) that turns the metric
   * settings below into pixels.
   */
  gravityPx: number
  /** Standard deviation of that prior, as a fraction of gravityPx. */
  gravityPriorFrac: number
  /** No more balls than this are tracked. Undefined: as many as show up. */
  maxBalls?: number

  // -- Measurement -----------------------------------------------------------
  /** Detection position noise, metres, and its floor in pixels. */
  measSigmaM: number
  measSigmaPx: number

  // -- Motion models ---------------------------------------------------------
  /** Airborne mode: white acceleration noise, m/s^1.5 (drag, spin, depth drift). */
  airAccelNoise: number
  /** In hand mode: white jerk noise, m/s^2.5. */
  handJerkNoise: number
  /** Mean time a ball stays airborne and in the hand, seconds: the mode switching rates. */
  airDwellSec: number
  handDwellSec: number
  /** How firmly the gravity observation is believed in each mode, as fractions of gravityPx. */
  gravityObsAirFrac: number
  gravityObsHandFrac: number

  // -- Gravity observation ---------------------------------------------------
  /** Window, seconds, over which a ball's vertical acceleration is measured. */
  accelWindowSec: number
  /** How many of those measurements the density estimate keeps per ball. */
  accelSamples: number

  // -- Association and track lifecycle ---------------------------------------
  /** Squared Mahalanobis distance beyond which a detection cannot be a ball's. */
  gate: number
  /** Detections a new track needs before it counts as a ball. */
  confirmHits: number
  /** A track not yet confirmed is dropped after missing this many frames in a row. */
  tentativeMaxMisses: number
  /** After this long unseen a ball is taken to be held, hidden by the hand, where it was last seen. */
  coastSec: number
  /** How far from there it may reappear: the hand's reach while hidden, metres. */
  handRadiusM: number
  /** A ball unseen for this long is gone (dropped, out of frame). */
  lostSec: number
}

export const DEFAULT_CONFIG: Omit<TrackerConfig, 'gravityPx'> = {
  gravityPriorFrac: 0.2,
  measSigmaM: 0.008,
  measSigmaPx: 1,
  airAccelNoise: 2,
  handJerkNoise: 400,
  airDwellSec: 0.5,
  handDwellSec: 0.25,
  gravityObsAirFrac: 0.05,
  gravityObsHandFrac: 0.5,
  accelWindowSec: 0.12,
  accelSamples: 40,
  gate: 25,
  confirmHits: 3,
  tentativeMaxMisses: 2,
  coastSec: 0.1,
  handRadiusM: 0.25,
  lostSec: 2,
}

/** A ball's state at one frame. */
export interface TrackSample {
  t: number
  /** Filtered position and velocity, pixels and pixels/s. */
  x: number
  y: number
  vx: number
  vy: number
  /** Gravity as this ball sees it, pixels/s^2: larger means nearer the camera. */
  gravityPx: number
  /** Probability that the ball is in a hand rather than airborne. */
  pHand: number
  /** The detection the ball was matched with this frame, if any. */
  detection?: Detection
}

export interface TrackSnapshot extends TrackSample {
  id: number
  /** False while the track has too few detections to count as a ball. */
  confirmed: boolean
}

/** One ball's whole history. */
export interface Track {
  id: number
  samples: TrackSample[]
}

/** One parabola: a ball from leaving a hand to landing in one. */
export interface Flight {
  /** Which ball it is: flights of one ball follow each other. */
  ball: number
  /**
   * The track the ball was on when caught, and when thrown. They differ
   * when the tracker lost the ball mid air and picked it up as a new track.
   */
  track: number
  trackAtThrow: number
  /** Throw and catch times, seconds. Accurate to about half a frame. */
  tThrow: number
  tCatch: number
  /** The hand it left and the hand it landed in, when the pose is known and it did so near one. */
  throwHand?: Hand
  catchHand?: Hand
  /** False when the track begins (or ends) mid flight, so the time is only where it was first (last) seen. */
  throwSeen: boolean
  catchSeen: boolean
  /**
   * The fitted path, t relative to tThrow:
   * x = x0 + vx t, y = y0 + vy t + a t^2 / 2 + j t^3 / 6
   * (y down, so vy < 0 going up).
   */
  x0: number
  y0: number
  vx: number
  vy: number
  /** Gravity as the flight shows it at the throw, pixels/s^2. */
  a: number
  /**
   * How that gravity changes along the flight, pixels/s^3: perspective
   * (a camera looking up) and drag. Zero for a flight too short to tell.
   */
  j: number
  /** Whether the flight's own gravity was fitted, rather than the expected one assumed. */
  fitted: boolean
  /** The top of the arc. */
  apex: { t: number; x: number; y: number }
  /** Rise from the throw point to the apex, metres (scaled by the flight's own gravity). */
  heightM: number
  /** Detections the fit used, and their RMS distance from it, pixels. */
  points: number
  /** When the ball was last seen on the path, seconds. */
  tLastSeen: number
  /**
   * The ball was seen falling on past the hands: nobody caught it. Only
   * known with the pose.
   */
  dropped?: boolean
  rms: number
}

/** One of the juggler's own hands (their left is on the right of the picture when they face the camera). */
export type Hand = 'left' | 'right'

/**
 * Where the juggler's hands and face are in one frame, pixels, from pose
 * estimation. Any of them may be missing when the pose model lost it.
 */
export interface PoseFrame {
  t: number
  left?: { x: number; y: number }
  right?: { x: number; y: number }
  /** Centre and radius of the face. */
  face?: { x: number; y: number; r: number }
}

/** Which side of the picture a hand is on. A juggler facing the camera has their right hand on the left. */
export type Side = 'left' | 'right'

export interface ThrowEvent {
  flight: number
  ball: number
  t: number
  side: Side
  /** The juggler's hand that threw it, when the pose is known. */
  hand?: Hand
  /** The beat it was thrown on, counted from the first throw seen. Undefined when the beat is. */
  beat?: number
  /**
   * Beats until the same ball is thrown again, a hold or a handoff
   * counting as a throw: the siteswap value. Undefined when it never is.
   */
  value?: number
  /** Time the ball spent in the hand before this throw, seconds. Undefined for a ball's first throw. */
  dwell?: number
}

/**
 * A throw that is no flight, read off the beat: a ball held through a beat
 * of its hand (a 2) or handed across to the other hand (a 1). Neither is
 * seen; what shows them is a ball that came down early for the throw after
 * it, on a beat its hand threw nothing.
 */
export interface UnseenThrow {
  ball: number
  /** When the hand would have thrown it, by the beat, seconds. */
  t: number
  hand: Hand
  beat: number
  value: 1 | 2
}

export interface CatchEvent {
  flight: number
  ball: number
  t: number
  side: Side
  /** The juggler's hand that caught it, when the pose is known. */
  hand?: Hand
}

export interface Analysis {
  /** How many balls the flights account for. */
  balls: number
  tracks: Track[]
  flights: Flight[]
  throws: ThrowEvent[]
  /** The 1s and 2s, which are no flights, where the beat shows them. Only with the pose. */
  unseen: UnseenThrow[]
  catches: CatchEvent[]
  /** Gravity as the camera sees it, pixels/s^2: the median over the flights. */
  gravityPx: number
  pxPerMetre: number
  /**
   * The length of one beat, seconds. With the hands known an empty beat
   * counts; without, it is the time between successive throws. Undefined
   * with fewer than two throws.
   */
  beatSec?: number
}
