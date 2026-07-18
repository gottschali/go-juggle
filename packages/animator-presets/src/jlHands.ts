// Re-exports the JL-derived hand layout table extracted at M1
// (data/animator/presets/jl-hands.json, data/animator/presets/extract-jl-hands.mjs).
// Not yet wired into real ChoreoFn generators -- that integration (replacing
// the untuned MM_TABLE etc. with these community-validated coordinates) is
// M4 work per docs/ANIMATOR_WORKPLAN.md. For now this just makes the raw
// table importable from the package that will eventually own it.
import jlHandsRaw from '../../../data/animator/presets/jl-hands.json' with { type: 'json' }

export { jlHandsRaw }
