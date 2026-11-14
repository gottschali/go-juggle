// @gojuggle/audio-tracker-react: React binding for the audio juggling counter.
// The only package in this pair allowed to depend on React.

export {
  useAudioCounter,
  estimatedCatches,
  mergedRun,
  type AudioRun,
  type UseAudioCounterOptions,
  type AudioCounterState,
} from './useAudioCounter'
export { analyzeAudioFile, MAX_FILE_BYTES } from './analyzeFile'
