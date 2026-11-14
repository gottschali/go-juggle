// @gojuggle/audio-tracker-core: hears juggling in audio.
//
// RunDetector is the whole pipeline, 16 kHz PCM in and timed runs out;
// MicrophoneCapture feeds it from the browser's microphone. Its parts (the
// feature front end, the model, the segmenter, the tempo estimate) are
// exported for the tests and tools that drive them one at a time.
//
// No React or other UI framework here: only Web Audio, a deliberate exception
// (like siteswap-core's WASM/Worker use). The offline replay harness
// (`replay.ts`) is not re-exported: it depends on the node-only audio backend
// and is imported directly by its test.

export {
  RunDetector,
  type DetectedRun,
  type RunDetectorEvent,
  type RunDetectorOptions,
} from './RunDetector.ts'
export { MicrophoneCapture } from './MicrophoneCapture.ts'
export { JugglingModel, type ModelSpec } from './detector.ts'
export {
  RunSegmenter,
  DEFAULT_SEGMENTER_CONFIG,
  type SegmenterConfig,
  type SegmentEvent,
} from './segmenter.ts'
export { TempoEstimator } from './tempo.ts'
export { NoiseMeter, NOISY_DB } from './noise.ts'
export { Resampler } from './resample.ts'
export { FeatureExtractor, SAMPLE_RATE, FRAME_SEC, N_MELS } from './features.ts'
