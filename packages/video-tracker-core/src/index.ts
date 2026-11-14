// @gojuggle/video-tracker-core: tracks juggling balls through a video's
// detections and reads flights, throws and catches off the tracks.
//
// Pure TypeScript with no DOM: the detector that finds the balls in each
// frame, the video decoding and the overlay live in the host (see
// video-tracker-react once it exists). BallTracker is causal, for a live
// feed; analyze() is the after-the-fact pass that fits whole flights.

export { BallTracker, G } from './tracker'
export { analyze, ballColor, type AnalyzeOptions } from './analyze'
export {
  detectBalls,
  keepColor,
  medianBackground,
  type Blob,
  type DetectorOptions,
  type Image,
  type Rgb,
} from './detect'
export { fitFlights, flightAt, type FlightOptions } from './flights'
export {
  DEFAULT_CONFIG,
  type Analysis,
  type CatchEvent,
  type Detection,
  type DetectionFrame,
  type Flight,
  type Side,
  type ThrowEvent,
  type Track,
  type TrackerConfig,
  type TrackSample,
  type TrackSnapshot,
} from './types'
