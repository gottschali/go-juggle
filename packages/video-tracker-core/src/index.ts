// @gojuggle/video-tracker-core: tracks juggling balls through a video's
// detections and reads flights, throws and catches off the tracks.
//
// Pure TypeScript with no DOM: the detector that finds the balls in each
// frame, the video decoding and the overlay live in the host (see
// video-tracker-react once it exists). BallTracker is causal, for a live
// feed; analyze() is the after-the-fact pass that fits whole flights.

export { BallTracker, G } from './tracker'
export { analyze, analyzeClip, ballColor, type AnalyzeOptions, type ClipAnalysis } from './analyze'
export {
  cropImage,
  findBlobs,
  medianBackground,
  movingPixels,
  movingRegion,
  type Blob,
  type BlobOptions,
  type Image,
  type Moving,
  type Region,
  type Rgb,
} from './detect'
export { flightAt } from './flights'
export {
  FACE_EVERY_SEC,
  FACE_STALE_SEC,
  MOTION_FPS,
  MOTION_WIDTH,
  aboveHead,
  findRuns,
  motionFrame,
  toGray,
  type JugglingRun,
  type MotionFrame,
} from './runs'
export {
  DEFAULT_CONFIG,
  type Analysis,
  type CatchEvent,
  type Detection,
  type DetectionFrame,
  type Flight,
  type Hand,
  type PoseFrame,
  type Side,
  type ThrowEvent,
  type Track,
  type TrackerConfig,
  type TrackSample,
  type TrackSnapshot,
  type UnseenThrow,
} from './types'
