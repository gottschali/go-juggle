// @gojuggle/audio-tracker-react — React binding for the audio juggling counter.
// The only package in this pair allowed to depend on React.

export {
  useAudioCounter,
  type UseAudioCounterOptions,
  type AudioCounterState,
} from "./useAudioCounter";
export { analyzeAudioFile, type AnalyzeFileOptions } from "./analyzeFile";
// The completed-run type that AudioCounterState.sequences and onSequence carry.
export type { Sequence } from "@gojuggle/audio-tracker-core";
