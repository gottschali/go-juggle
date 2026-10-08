// The hand-layout tables of Juggling Lab's basic_solo.jml: each pattern's
// `hands=` string, parsed (data/jl-hands.json, written by
// data/extract-jl-hands.mjs). jlPresets.ts turns a selection of them into
// presets.
import jlHandsRaw from '../data/jl-hands.json' with { type: 'json' }

export { jlHandsRaw }
