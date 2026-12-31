// @gojuggle/video-tracker-react: runs the video tracker in the browser, on a
// video element, and binds it to React. The tracking itself is
// @gojuggle/video-tracker-core.

export { analyzeVideo, type AnalyzeVideoOptions, type VideoAnalysis } from './analyzeVideo'
export { useVideoTracker, type VideoTrackerState } from './useVideoTracker'
export { findRuns, type FindRunsOptions, type RunScan } from './findRuns'
export { useRunFinder, type RunFinderState } from './useRunFinder'
export { type PoseAssets } from './pose'
export { type PictureRegion } from './motionReader'
export {
  flightAt,
  type Analysis,
  type Flight,
  type JugglingRun,
  type ThrowEvent,
} from '@gojuggle/video-tracker-core'
export { PracticeRecorder, practiceSupported } from './practice/recorder'
export type { PracticeSnapshot, RecorderOptions } from './practice/recorder'
export { RunWatch, type WatchedRuns } from './practice/runWatch'
export { clipThumbnails, exportAnnotated, exportClip, muxSnapshot } from './practice/clip'
export type { AnnotatedOptions, ClipCrop, ExportOptions } from './practice/clip'
