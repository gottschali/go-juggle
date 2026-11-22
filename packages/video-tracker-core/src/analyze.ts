import { detectionNoise, fitFlights, flightAt, type RawFlight } from './flights'
import {
  ballsByHand,
  endAtHand,
  flightHands,
  leavesHand,
  maskFace,
  poseAtTimes,
  startAtHand,
  USUAL_DWELL_QUANTILE,
} from './hands'
import { gravityFromPaths } from './scale'
import { BallTracker, G } from './tracker'
import {
  DEFAULT_CONFIG,
  type Analysis,
  type CatchEvent,
  type DetectionFrame,
  type Flight,
  type Hand,
  type PoseFrame,
  type Side,
  type ThrowEvent,
  type Track,
  type TrackerConfig,
  type UnseenThrow,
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

/** The whole number nearest to x that is at least 1 and, when odd is given, odd or even as it says. */
function nearestCount(x: number, odd?: boolean): number {
  if (odd === undefined) return Math.max(1, Math.round(x))
  return odd ? Math.max(1, 2 * Math.round((x - 1) / 2) + 1) : Math.max(2, 2 * Math.round(x / 2))
}

/**
 * The length of one beat, and the beat each throw falls on.
 *
 * Not every beat has a throw: 70706 throws on three beats in five, and
 * the gap between throws alone would make its beat two thirds too long.
 * The hands say which beats were skipped, as they take turns by the beat:
 * two throws from one hand are an even number of beats apart, two from
 * different hands an odd number. Without the hands every gap counts as
 * whole beats as it is, and a pattern with empty beats comes out wrong.
 *
 * The first guess is the gap over a few throws, taking the fewest beats
 * the hands allow; then every throw is put on the beat nearest to it and
 * the beat length taken again from how many beats those few throws span.
 */
function beats(
  all: number[],
  allHands: (Hand | undefined)[],
): { beatSec?: number; index: number[] } {
  if (all.length < 2) return { index: all.map(() => 0) }
  // With the hands known for most throws, the few that have none are left
  // out of the fit: they are mostly not throws at all (a ball bobbled, a
  // piece of a flight), and each would count as a beat of its own.
  const handed = allHands.filter((hand) => hand).length
  const solid = all.map((_, k) => handed < 0.6 * all.length || allHands[k] !== undefined)
  const times = all.filter((_, k) => solid[k])
  const hands = allHands.filter((_, k) => solid[k])
  if (times.length < 2) return { index: all.map(() => 0) }
  // Whether throw k is an odd number of beats after the throw before it.
  const odd = times.map((_, k) =>
    k > 0 && hands[k] && hands[k - 1] ? hands[k] !== hands[k - 1] : undefined,
  )
  const fewest = odd.map((o) => (o === false ? 2 : 1))
  // Gaps across several throws, so that the frame interval the times are
  // rounded to does not show in the guess.
  const span = Math.min(8, times.length - 1)
  let beatSec = median(
    times.slice(span).map((t, k) => {
      const count = fewest.slice(k + 1, k + span + 1).reduce((a, b) => a + b, 0)
      return (t - times[k]) / count
    }),
  )
  // A better first guess where there is one: a hand throws every second
  // beat, or less often when it holds a ball or has none, never more. So
  // the shorter of the gaps between one hand's throws are two beats.
  const own: number[] = []
  for (const hand of ['left', 'right'] as const) {
    const mine = times.filter((_, k) => hands[k] === hand)
    mine.slice(1).forEach((t, k) => own.push(t - mine[k]))
  }
  if (own.length >= 6) {
    own.sort((x, y) => x - y)
    beatSec = own[Math.floor(0.3 * own.length)] / 2
  }
  let index = [0]
  for (let round = 0; round < 5; round++) {
    // Beats are counted from throw to throw, so a guess slightly off does
    // not add up to a whole beat by the end of the clip.
    index = [0]
    for (let k = 1; k < times.length; k++) {
      index.push(index[k - 1] + nearestCount((times[k] - times[k - 1]) / beatSec, odd[k]))
    }
    // What most gaps agree on, not a line through all the throws: where the
    // juggling breaks down, at the start, the end and a drop, throws are
    // found that are none, and the count runs ahead of the clock there.
    // Gap by gap, since a throw that is none spoils only the two gaps beside
    // it, where it spoils every stretch of several throws it lies in. A
    // single gap is only known to the frame, a third of a beat at 30 frames
    // a second, so the middle half of them is averaged, each by the beats
    // it spans: the frame makes some gaps long and as many short, and
    // cutting as many off each end keeps the average where it was.
    const gaps = times
      .slice(1)
      .map((t, k) => ({ sec: t - times[k], count: index[k + 1] - index[k] }))
      .sort((a, b) => a.sec / a.count - b.sec / b.count)
    const kept = gaps.slice(Math.floor(gaps.length / 4), Math.ceil((3 * gaps.length) / 4))
    const sec = kept.reduce((s, g) => s + g.sec, 0)
    const count = kept.reduce((s, g) => s + g.count, 0)
    const fitted = count > 0 ? sec / count : beatSec
    if (Math.abs(fitted - beatSec) < 1e-6) break
    beatSec = fitted
  }
  // The throws left out sit on the beat nearest to them, after the one before.
  const whole: number[] = []
  let k = -1
  all.forEach((t, n) => {
    if (solid[n]) whole.push(index[++k])
    else if (k < 0) whole.push(0)
    else whole.push(index[k] + Math.round((t - times[k]) / beatSec))
  })
  return { beatSec, index: whole }
}

type Handed = RawFlight & { throwHand?: Hand; catchHand?: Hand }

/** A flight that stays within this of a hand, metres, is a ball carried. */
const HAND_M = 0.15
/** A ball caught has come down at least this far from its top, metres. */
const FALL_M = 0.1

/**
 * A flight that ends at its top was not caught there: the ball was lost on
 * its way up and nothing says where it came down. Nor was one that was
 * seen falling on past the hands.
 */
function caughtOnlyAfterFalling<T extends RawFlight>(flight: T, gravityPx: number): T {
  const fell = flightAt(flight, flight.tCatch).y - flight.apex.y
  return fell >= (FALL_M * gravityPx) / G && !flight.dropped
    ? flight
    : { ...flight, catchSeen: false }
}

/** A hand does not throw again sooner than this, seconds. */
const REPEAT_SEC = 0.1

/**
 * Drops the lesser of two flights that one hand threw at the same moment.
 * It throws one ball at a time, so they are one ball seen twice: followed
 * by two tracks, or its way up taken for a flight of its own beside the
 * whole. The one made of more detections is the flight.
 */
function withoutDoubles(flights: Handed[]): Handed[] {
  const dropped = new Set<number>()
  flights.forEach((a, i) => {
    flights.forEach((b, j) => {
      if (j <= i || dropped.has(i) || dropped.has(j)) return
      if (!a.throwSeen || !b.throwSeen || Math.abs(a.tThrow - b.tThrow) >= REPEAT_SEC) return
      if (a.throwHand && b.throwHand && a.throwHand !== b.throwHand) return
      dropped.add(a.points >= b.points ? j : i)
    })
  })
  return flights.filter((_, i) => !dropped.has(i))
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

/**
 * Reads the 1s and 2s off the throws. A ball held through a beat of its
 * hand (a 2) or handed across (a 1) makes no flight, so the flight before
 * it seems to run on to the ball's next throw: in 552 the 5 before a 2
 * reads 7. What gives it away is the flight itself, which came down in
 * time for a 5, not a 7. Its time in the air and the clip's usual dwell
 * say what it was; the beats left over, up to the ball's next throw, were
 * spent in the hands. Back in the hand that caught it, they were 2s, one
 * per beat of that hand; in the other hand, one of them was a 1.
 *
 * This takes the hands at both ends of the flight and of the next one, as
 * the beats in between are counted in steps of two. And a beat the ball is
 * said to have been held on must have no flight of its own: one hand
 * throws one ball a beat, so where another ball left that hand then, the
 * flight's value was read long for another reason (a ball given to the
 * wrong hand, a catch where there was none) and is left as it was.
 */
function holdsAndHandoffs(flights: Flight[], throws: ThrowEvent[], beatSec: number): UnseenThrow[] {
  const dwells = throws.flatMap((thr) =>
    thr.dwell !== undefined && thr.dwell > 0 ? [thr.dwell] : [],
  )
  if (dwells.length < 5) return []
  dwells.sort((a, b) => a - b)
  const dwellSec = dwells[Math.floor(USUAL_DWELL_QUANTILE * dwells.length)]
  const taken = new Set(throws.flatMap((thr) => (thr.beat === undefined ? [] : [thr.beat])))
  const next = new Map<ThrowEvent, ThrowEvent>()
  const last = new Map<number, ThrowEvent>()
  for (const thr of throws) {
    const before = last.get(thr.ball)
    if (before) next.set(before, thr)
    last.set(thr.ball, thr)
  }
  const unseen: UnseenThrow[] = []
  for (const thr of throws) {
    const after = next.get(thr)
    const flight = flights[thr.flight]
    const caught = flight.catchHand
    if (!after || thr.value === undefined || thr.beat === undefined) continue
    if (!flight.catchSeen || !thr.hand || !caught || !after.hand) continue
    const own = nearestCount(
      (flight.tCatch - flight.tThrow + dwellSec) / beatSec,
      caught !== thr.hand,
    )
    const left = thr.value - own
    if (left <= 0) continue
    // Back in the hand that caught it: 2s only. Over to the other hand: a
    // 1 as well, taken to come last, the ball held first and then passed.
    const across = caught !== after.hand
    if (across !== (left % 2 === 1)) continue
    const values: (1 | 2)[] = [...Array<2>((left - (across ? 1 : 0)) / 2).fill(2)]
    if (across) values.push(1)
    const start = thr.beat
    const beats: number[] = []
    let beat = start + own
    for (const value of values) {
      beats.push(beat)
      beat += value
    }
    if (beats.some((b) => taken.has(b))) continue
    // Each leaves the hand that caught the ball: a 2 stays in it, a 1 is
    // passed from it.
    values.forEach((value, k) => {
      taken.add(beats[k])
      unseen.push({
        ball: thr.ball,
        t: thr.t + (beats[k] - start) * beatSec,
        hand: caught,
        beat: beats[k],
        value,
      })
    })
    thr.value = own
  }
  return unseen.sort((a, b) => a.beat - b.beat)
}

function events(flights: Flight[]): Pick<Analysis, 'throws' | 'unseen' | 'catches' | 'beatSec'> {
  const throwX = flights.map((f) => f.x0)
  const catchX = flights.map((f) => flightAt(f, f.tCatch).x)
  const side = sides([...throwX, ...catchX])
  const order = flights
    .map((_, i) => i)
    .filter((i) => flights[i].throwSeen)
    .sort((a, b) => flights[a].tThrow - flights[b].tThrow)
  const { beatSec, index } = beats(
    order.map((f) => flights[f].tThrow),
    order.map((f) => flights[f].throwHand),
  )

  // A throw's value is the beats until its ball is thrown again (the paper's
  // transition matrix, read along one ball's row), by time rather than by
  // counting throws, so a throw that went unseen does not shift the rest.
  const previous = new Map<number, number>()
  const throws: ThrowEvent[] = order.map((f, k) => ({
    flight: f,
    ball: flights[f].ball,
    t: flights[f].tThrow,
    side: side[f],
    hand: flights[f].throwHand,
    beat: beatSec ? index[k] : undefined,
  }))
  throws.forEach((thr, k) => {
    const before = previous.get(thr.ball)
    if (before !== undefined) {
      const earlier = throws[before]
      thr.dwell = thr.t - flights[earlier.flight].tCatch
      if (beatSec) {
        // A ball back in the hand that threw it has been away an even number of beats.
        const odd = thr.hand && earlier.hand ? thr.hand !== earlier.hand : undefined
        earlier.value = nearestCount((thr.t - earlier.t) / beatSec, odd)
      }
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
  const unseen = beatSec ? holdsAndHandoffs(flights, throws, beatSec) : []
  return { throws, unseen, catches, beatSec }
}

/** How often the balls in play are counted, seconds. */
const COUNT_STEP_SEC = 0.05

/**
 * How many balls are juggled: how many of the balls the flights make up
 * are in play at once, from a ball's first throw to its last catch, over
 * most of the clip. Not how many balls the flights make up: a ball that is
 * lost and found again, or a piece of a fall that no flight took up, is a
 * ball of its own there, and either adds one more for the rest of the
 * clip. Here the one adds nothing, being in play when the ball it stands
 * for is not, and the other one for a moment.
 */
function ballsInPlay(flights: Flight[], identities: number): number {
  const start = new Array<number>(identities).fill(Infinity)
  const end = new Array<number>(identities).fill(-Infinity)
  for (const f of flights) {
    start[f.ball] = Math.min(start[f.ball], f.tThrow)
    end[f.ball] = Math.max(end[f.ball], f.tCatch)
  }
  const first = Math.min(...start)
  const last = Math.max(...end)
  if (!(last > first)) return identities
  const counts: number[] = []
  for (let t = first; t <= last; t += COUNT_STEP_SEC) {
    counts.push(start.filter((s, b) => s <= t && t <= end[b]).length)
  }
  return median(counts)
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
    pose: sparse,
    handReachM = 0.35,
    passes = 3,
    ...overrides
  } = options
  // The hands at every frame, from however few the pose was estimated on.
  const pose =
    sparse &&
    poseAtTimes(
      sparse,
      all.map((f) => f.t),
    )
  const frames = pose ? maskFace(all, pose) : all
  // The scale, from what falls in the picture; from how large the blobs are
  // only where too little is seen falling to tell.
  const guess =
    overrides.gravityPx ?? gravityFromPaths(frames) ?? gravityFromRadii(frames, ballDiameterM)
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
    const ballPx = (ballDiameterM / 2) * (config.gravityPx / G)
    const flightOptions = {
      gravityPx: config.gravityPx,
      noisePx,
      minFlightSec,
      minSpanM,
      // How large a ball is in the picture, by the scale: most blobs are not
      // balls, and where the body is full of small ones their middle size
      // says nothing about the balls'. Half of it for telling a flight from
      // what is none, all of it for putting a flight's pieces together.
      radiusPx: Math.max(radiusPx ?? 0, 0.5 * ballPx),
      ballPx,
    }
    raw = fitFlights(tracks, frames, flightOptions)
    // What the clip itself says about gravity and the detector's noise
    // replaces the guesses, and the clip is tracked again if they differ.
    // From the flights seen longest, where there are some: a few detections
    // show whatever gravity the fit was allowed.
    const fitted = raw.filter((f) => f.fitted)
    const long = fitted.filter((f) => f.points >= 12)
    const measured = (long.length >= 3 ? long : fitted).map(
      (f) => f.a + (f.j * (f.tCatch - f.tThrow)) / 2,
    )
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
  let identities = 0
  if (pose) {
    const reachPx = (handReachM * config.gravityPx) / G
    const withHands: Handed[] = raw
      .filter((f) => leavesHand(f, pose, (HAND_M * config.gravityPx) / G))
      .map((f) => startAtHand(f, pose, 0.35 * reachPx))
      .map((f) => endAtHand(f, pose, 0.35 * reachPx, reachPx))
      .map((f) => ({ ...f, ...flightHands(f, pose, reachPx) }))
    const single = withoutDoubles(withHands.map((f) => caughtOnlyAfterFalling(f, config.gravityPx)))
    const byHand = ballsByHand(single, 0.3 * reachPx)
    flights = single.map((f, i) => ({ ...f, ball: byHand.ball[i] }))
    identities = byHand.balls
  } else {
    // Flights of one ball follow each other on a track; a flight that
    // changed tracks in the air hands the ball from one to the other.
    const ballOnTrack = new Map<number, number>()
    flights = raw.map((flight) => {
      const f = caughtOnlyAfterFalling(flight, config.gravityPx)
      const ball = ballOnTrack.get(f.trackAtThrow) ?? identities++
      ballOnTrack.delete(f.trackAtThrow)
      ballOnTrack.set(f.track, ball)
      return { ...f, ball }
    })
  }
  // A track that never flew was not a ball: a hand, a sleeve, a reflection.
  const flew = new Set(flights.flatMap((f) => [f.track, f.trackAtThrow]))
  tracks = tracks.filter((t) => flew.has(t.id))
  return {
    balls: ballsInPlay(flights, identities),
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

/** A flight seen at least this often is a ball beyond doubt. */
const SURE_POINTS = 15
/** Narrowing to the balls' colour may lose this share of what was seen of such flights, no more. */
const KEPT_SHARE = 0.85

/** How much of the clip's sure flights was seen: their detections, counted. */
const seenInFlight = (analysis: Analysis): number =>
  analysis.flights.reduce((sum, f) => sum + (f.points >= SURE_POINTS ? f.points : 0), 0)

export interface ClipAnalysis {
  analysis: Analysis
  /** The balls' colour as the first look found it, whether or not it was used. */
  color?: [number, number, number]
  /** The detections of that colour, when the clip was looked at again for them. */
  ofColor?: DetectionFrame[]
  /** Whether the analysis is of the detections of that colour, or of all of them. */
  narrowed: boolean
}

/**
 * Analyses a clip in the two looks the page takes: one at everything that
 * moves, for the scale and the balls' colour, then one at what has that
 * colour, which leaves out sleeves, hands and shadows.
 *
 * Unless that leaves out balls. Balls of several colours, or balls that
 * change colour between the light and the juggler's shadow, have no one
 * colour, and looking for one finds a part of them: on such a clip the
 * second look sees far less in the air than the first did. Then
 * everything that moves is analysed after all.
 *
 * `narrow` gives the detections of a colour, or nothing when there is no
 * narrowing to do (the user picked the colour, and the first look already
 * has only that).
 */
export function analyzeClip(
  anyColor: DetectionFrame[],
  narrow: (color: [number, number, number]) => DetectionFrame[] | undefined,
  options: AnalyzeOptions = {},
): ClipAnalysis {
  // The first look is only for the colour and the scale, so one pass over
  // the clip does; the analysis proper starts from the gravity it measured.
  const firstLook = analyze(anyColor, { ...options, passes: 1 })
  const settled = { ...options, gravityPx: firstLook.gravityPx }
  const color = ballColor(firstLook)
  const ofColor = color && narrow(color)
  if (ofColor) {
    const analysis = analyze(ofColor, settled)
    if (seenInFlight(analysis) >= KEPT_SHARE * seenInFlight(firstLook)) {
      return { analysis, color, ofColor, narrowed: true }
    }
  }
  return { analysis: analyze(anyColor, settled), color, ofColor, narrowed: false }
}
