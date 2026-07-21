// @gojuggle/audio-tracker-core — framework-agnostic juggling-catch tracking.
//
// The pure state machine (JugglingTracker) plus the interim energy→probability
// signal source (SignalAdapter), the browser audio front-end (AudioProcessor /
// AudioPreparer), a UI-agnostic bridge onto a count/sequence callback interface
// (TrackerBridge), and the synthetic stream generator used by the tests.
//
// No React/Svelte/DOM-framework imports live here — only Web Audio, which is a
// deliberate exception (like siteswap-core's WASM/Worker use). The offline
// replay harness (`replay.ts`) is NOT re-exported here: it depends on the
// node-only audio backend and is imported directly by its test.

export { JugglingTracker } from "./tracker";
export {
  DEFAULT_CONFIG,
  type Frame,
  type FirstThrowPolicy,
  type TrackerConfig,
  type TrackerEvent,
  type RunEndReason,
  type DebugInfo,
} from "./types";
export {
  SignalAdapter,
  DEFAULT_SIGNAL_ADAPTER_CONFIG,
  type SignalAdapterConfig,
} from "./SignalAdapter";
export {
  synthesize,
  periodicRun,
  makeRng,
  type BumpSpec,
  type SynthOptions,
} from "./synth";
export { AudioProcessor } from "./AudioProcessor";
export { AudioPreparer } from "./AudioPreparer";
export { TrackerBridge } from "./TrackerBridge";
export { Sequence, type Event } from "./sequence";
