// JIF shape reference: docs/ANIMATOR_WORKPLAN.md M1 (passist src/lib/jif.mjs).
// This package owns the format's types; real parse/serialize logic
// (round-tripping data/animator/fixtures/{jif,jml}) lands at M3/M4 per
// docs/ANIMATOR_WORKPLAN.md. For M2 it's intentionally just the type that
// used to live in frontend/src/lib/jif.ts -- app-specific JIF *construction*
// (e.g. vanillaSiteswapToJif, which depends on the app's own color/notation
// helpers) stays in the app rather than moving here.
export interface Jif {
  jugglers: { position: [number, number, number]; lookAt: [number, number, number] }[]
  limbs: { juggler: number; type: string }[]
  props: { color: string; type: string }[]
  throws: { time: number; duration: number; from: number; to: number; label: string }[]
  timeStretchFactor: number
  repetition: { period: number }
}
