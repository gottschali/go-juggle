import { detectionNoise, fitFlights, flightAt, type RawFlight } from './flights'
import { ballsByHand, endAtHand, flightHands, maskFace } from './hands'
import { BallTracker, G } from './tracker'
import {
  DEFAULT_CONFIG,
  type Analysis,
  type CatchEvent,
  type DetectionFrame,
  type Flight,
  type PoseFrame,
  type Side,
  type ThrowEvent,
  type Track,
  type TrackerConfig,
} from './types'

export interface AnalyzeOptions extends Partial<TrackerConfig> {
  /**
   * Diameter of the balls, metres. With detections that carry a radius it
   * gives the first guess of the scale when gravityPx is not set.
   */
  ballDiameterM?: number
  /** Shorter airborne stretches than this are not flights, seconds. */
  minFlightSec?: number
  /** Nor are ones covering less height than this, metres. */
  minSpanM?: number
  /**
   * Where the juggler's hands and face are, frame by frame. With it, throws
   * and catches are given to a hand and a ball keeps its identity through
   * the hand; without, the tracker's own tracks have to do.
   */
  pose?: PoseFrame[]
  /** How far from a hand a flight may begin or end and still be that hand's, metres. */
  handReachM?: number
  /**
   * How many times at most the clip is tracked while gravity and the noise
   * settle. One is enough for a first look, or when gravityPx is already
   * what an earlier analysis of the clip measured.
   */
  passes?: number
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/** A first guess of gravity in pixels from how large the balls look. */
function gravityFromRadii(frames: DetectionFrame[], ballDiameterM: number): number | undefined {
  const radii = frames.flatMap((f) => f.detections.flatMap((d) => (d.r ? [d.r] : [])))
  if (radii.length === 0) return undefined
  return ((2 * median(radii)) / ballDiameterM) * G
}

function track(frames: DetectionFrame[], config: TrackerConfig): Track[] {
  const tracker = new BallTracker(config)
  const tracks = new Map<number, Track & { confirmed: boolean }>()
  for (const frame of frames) {
    for (const { id, confirmed, ...sample } of tracker.step(frame)) {
      let entry = tracks.get(id)
      if (!entry) tracks.set(id, (entry = { id, samples: [], confirmed: false }))
      entry.samples.push(sample)
      entry.confirmed ||= confirmed
    }
  }
  return [...tracks.values()].filter((t) => t.confirmed).map(({ id, samples }) => ({ id, samples }))
}

/**
 * The time between throws. The median gap over a few throws is the first guess; then every
 * throw is put on the beat nearest to it and the beat length fitted to all
 * of them, which a few missed or extra throws barely move.
 */
function beat(times: number[]): number | undefined {
  if (times.length < 2) return undefined
  // Gaps across several throws, so that the frame interval the times are
  // rounded to does not show in the guess.
  const span = Math.min(8, times.length - 1)
  let beatSec = median(times.slice(span).map((t, k) => (t - times[k]) / span))
  for (let round = 0; round < 5; round++) {
    // Beats are counted from throw to throw, so a guess slightly off does
    // not add up to a whole beat by the end of the clip.
    const index = [0]
    for (let k = 1; k < times.length; k++) {
      index.push(index[k - 1] + Math.round((times[k] - times[k - 1]) / beatSec))
    }
    const n = times.length
    const meanI = index.reduce((a, b) => a + b, 0) / n
    const meanT = times.reduce((a, b) => a + b, 0) / n
    const cov = index.reduce((sum, v, k) => sum + (v - meanI) * (times[k] - meanT), 0)
    const variance = index.reduce((sum, v) => sum + (v - meanI) ** 2, 0)
    if (variance === 0) break
    beatSec = cov / variance
  }
  return beatSec
}

/** Splits positions across the picture into a left and a right group (two-means). */
function sides(xs: number[]): Side[] {
  if (xs.length === 0) return []
  let left = Math.min(...xs)
  let right = Math.max(...xs)
  let isRight = xs.map(() => false)
  for (let round = 0; round < 20; round++) {
    isRight = xs.map((x) => Math.abs(x - right) < Math.abs(x - left))
    const l = xs.filter((_, i) => !isRight[i])
    const r = xs.filter((_, i) => isRight[i])
    if (l.length === 0 || r.length === 0) break
    left = l.reduce((a, b) => a + b, 0) / l.length
    right = r.reduce((a, b) => a + b, 0) / r.length
  }
  return isRight.map((r) => (r ? 'right' : 'left'))
}

function events(flights: Flight[]): Pick<Analysis, 'throws' | 'catches' | 'beatSec'> {
  const throwX = flights.map((f) => f.x0)
  const catchX = flights.map((f) => flightAt(f, f.tCatch).x)
  const side = sides([...throwX, ...catchX])
  const order = flights
    .map((_, i) => i)
    .filter((i) => flights[i].throwSeen)
    .sort((a, b) => flights[a].tThrow - flights[b].tThrow)
  const times = order.map((f) => flights[f].tThrow)
  const beatSec = beat(times)

  // A throw's value is the beats until its ball is thrown again (the paper's
  // transition matrix, read along one ball's row), by time rather than by
  // counting throws, so a throw that went unseen does not shift the rest.
  const previous = new Map<number, number>()
  const throws: ThrowEvent[] = order.map((f) => ({
    flight: f,
    ball: flights[f].ball,
    t: flights[f].tThrow,
    side: side[f],
    hand: flights[f].throwHand,
  }))
  throws.forEach((thr, k) => {
    const before = previous.get(thr.ball)
    if (before !== undefined) {
      const earlier = throws[before]
      thr.dwell = thr.t - flights[earlier.flight].tCatch
      if (beatSec) earlier.value = Math.round((thr.t - earlier.t) / beatSec)
    }
    previous.set(thr.ball, k)
  })
  const catches: CatchEvent[] = flights
    .map((flight, f) => ({
      flight: f,
      ball: flight.ball,
      t: flight.tCatch,
      side: side[flights.length + f],
      hand: flight.catchHand,
    }))
    .filter((c) => flights[c.flight].catchSeen)
    .sort((a, b) => a.t - b.t)
  return { throws, catches, beatSec }
}

/**
 * Analyses a whole clip's detections after the fact: tracks the balls, fits
 * their flights, and reads the throws and catches off them.
 *
 * The camera's gravity sets every scale in the tracker, and nothing knows
 * it up front. So the clip is tracked with a first guess (from the size of
 * the balls, or gravityPx if given), gravity is measured from the flights
 * that came out, and when it differs the clip is tracked again with it.
 */
export function analyze(all: DetectionFrame[], options: AnalyzeOptions = {}): Analysis {
  const {
    ballDiameterM = 0.07,
    minFlightSec = 0.1,
    minSpanM = 0.06,
    pose,
    handReachM = 0.35,
    passes = 3,
    ...overrides
  } = options
  const frames = pose ? maskFace(all, pose) : all
  const guess = overrides.gravityPx ?? gravityFromRadii(frames, ballDiameterM)
  if (guess === undefined) {
    throw new Error('analyze needs gravityPx, or detections with a radius to guess it from')
  }
  let config: TrackerConfig = { ...DEFAULT_CONFIG, ...overrides, gravityPx: guess }
  let tracks: Track[] = []
  let raw: RawFlight[] = []
  const radii = frames.flatMap((f) => f.detections.flatMap((d) => (d.r ? [d.r] : [])))
  const radiusPx = radii.length > 0 ? median(radii) : undefined
  for (let pass = 0; pass < passes; pass++) {
    tracks = track(frames, config)
    const noisePx = detectionNoise(tracks) ?? config.measSigmaPx
    const flightOptions = {
      gravityPx: config.gravityPx,
      noisePx,
      minFlightSec,
      minSpanM,
      radiusPx,
    }
    raw = fitFlights(tracks, frames, flightOptions)
    // What the clip itself says about gravity and the detector's noise
    // replaces the guesses, and the clip is tracked again if they differ.
    const measured = raw.filter((f) => f.fitted).map((f) => f.a + (f.j * (f.tCatch - f.tThrow)) / 2)
    const gravityPx = measured.length >= 3 ? median(measured) : config.gravityPx
    const settled = Math.abs(gravityPx - config.gravityPx) < 0.03 * config.gravityPx && pass > 0
    if (settled) break
    config = {
      ...config,
      gravityPx,
      gravityPriorFrac: Math.min(config.gravityPriorFrac, 0.1),
      measSigmaM: 0,
      // A blob's centre is never better than a fraction of its size.
      measSigmaPx: Math.max(noisePx, 0.3 * (radiusPx ?? 0), 0.3),
    }
  }
  let flights: Flight[]
  let balls = 0
  if (pose) {
    const reachPx = (handReachM * config.gravityPx) / G
    const withHands = raw
      .map((f) => endAtHand(f, pose, 0.35 * reachPx, reachPx))
      .map((f) => ({ ...f, ...flightHands(f, pose, reachPx) }))
    const byHand = ballsByHand(withHands, 0.3 * reachPx)
    flights = withHands.map((f, i) => ({ ...f, ball: byHand.ball[i] }))
    balls = byHand.balls
  } else {
    // Flights of one ball follow each other on a track; a flight that
    // changed tracks in the air hands the ball from one to the other.
    const ballOnTrack = new Map<number, number>()
    flights = raw.map((f) => {
      const ball = ballOnTrack.get(f.trackAtThrow) ?? balls++
      ballOnTrack.delete(f.trackAtThrow)
      ballOnTrack.set(f.track, ball)
      return { ...f, ball }
    })
  }
  // A track that never flew was not a ball: a hand, a sleeve, a reflection.
  const flew = new Set(flights.flatMap((f) => [f.track, f.trackAtThrow]))
  tracks = tracks.filter((t) => flew.has(t.id))
  return {
    balls,
    tracks,
    flights,
    ...events(flights),
    gravityPx: config.gravityPx,
    pxPerMetre: config.gravityPx / G,
  }
}

/**
 * The colour of the balls, from an analysis of detections found without
 * knowing it: the median colour along the flights. A flight is a ball
 * beyond doubt, which no amount of looking at single blobs can say.
 */
export function ballColor(analysis: Analysis): [number, number, number] | undefined {
  const byTrack = new Map(analysis.tracks.map((t) => [t.id, t]))
  const channels: number[][] = [[], [], []]
  for (const flight of analysis.flights) {
    if (flight.heightM < 0.15) continue
    for (const sample of byTrack.get(flight.track)?.samples ?? []) {
      const color = sample.detection?.color
      if (!color || sample.t < flight.tThrow || sample.t > flight.tCatch) continue
      color.forEach((v, c) => channels[c].push(v))
    }
  }
  if (channels[0].length === 0) return undefined
  return [median(channels[0]), median(channels[1]), median(channels[2])]
}
