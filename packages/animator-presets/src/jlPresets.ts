import { choreoFromEvents, type Preset } from '@gojuggle/animator-core'
import { jlHandsToChoreo, jmlToChoreo, parseJml } from '@gojuggle/jif-io'
import jlJmlRaw from '../data/jl-jml.json' with { type: 'json' }
import { jlHandsRaw } from './jlHands'

// Presets built from Juggling Lab's hand-layout tables (data/jl-hands.json),
// selected by exact title. `autoPattern` marks tables authored for one
// specific siteswap (like the hand-made `factory` preset); the other styles
// apply to any pattern. JL `bps` maps to our tempo (both beats/second) and
// JL `dwell` is already in beats.
//
// A table makes the list when it runs its own pattern without warnings
// (reach, collisions, clamped dwell) and passes matrix.test.ts' structural
// invariants. Others would need work first: Over the Head and Reachunder
// exceed the rig's reach, and Carry breaks the seamless loop on 441 at the
// longest dwell.
const JL_SELECTION: {
  key: string
  title: string
  label: string
  autoPattern?: boolean
}[] = [
  { key: 'wide', title: 'Wide Cascade', label: 'Wide cascade' },
  { key: 'crossedarms', title: 'Crossed Arm Reverse', label: 'Crossed-arm reverse cascade' },
  { key: 'tennis', title: "Juggler's Tennis", label: "Juggler's tennis" },
  { key: 'windmill', title: 'False Shower (Windmill)', label: 'Windmill (false shower)' },
  { key: 'arches', title: 'Arches', label: 'Arches' },
  { key: 'millsmess', title: 'Standard Mills Mess', label: 'Mills Mess' },
  { key: 'reversemills', title: 'Reverse Mills Mess', label: 'Reverse Mills Mess' },
  { key: 'halfmess', title: 'Half Mess', label: 'Half Mess' },
  { key: 'bostonmess', title: 'Boston Mess A', label: 'Boston Mess' },
  {
    key: 'machine',
    title: 'Robot (Machine,Factory)',
    label: 'The machine (robot)',
    autoPattern: true,
  },
  { key: 'burkes', title: "Burke's Barrage", label: "Burke's Barrage", autoPattern: true },
  {
    key: 'rubensteins',
    title: "Rubenstein's Revenge",
    label: "Rubenstein's Revenge",
    autoPattern: true,
  },
  {
    key: 'apple',
    title: 'Eating an Apple (for light eaters)',
    label: 'Eating an apple',
    autoPattern: true,
  },
  { key: 'columns', title: '4-Columns (Pistons)', label: 'Columns (4 balls)', autoPattern: true },
  { key: 'box', title: '4-ball Box A', label: 'Box (4 balls, 633)', autoPattern: true },
  {
    key: 'burkes4',
    title: "4-ball Burke's Barrage",
    label: "Burke's Barrage (4 balls)",
    autoPattern: true,
  },
  // Hand movements of Library of Juggling tricks (internal/builtin's
  // libraryofjuggling-animation.json), each for its own pattern.
  { key: 'seesawbox', title: 'Box (See Saw)', label: 'Box (see saw)', autoPattern: true },
  {
    key: 'lukesshuffle',
    title: "See Saw Shuffle (Luke's Shuffle)",
    label: "Luke's Shuffle",
    autoPattern: true,
  },
  { key: 'columns3', title: '1Up-2Up A (Columns)', label: 'Columns (3 balls)', autoPattern: true },
  { key: 'yoyo', title: 'Yo-Yo', label: 'Yo-Yo', autoPattern: true },
  { key: 'oyoy', title: 'Oy-Oy', label: 'Oy-oy', autoPattern: true },
  {
    key: 'millsmess4',
    title: '4-ball Mills Mess',
    label: 'Mills Mess (4 balls)',
    autoPattern: true,
  },
  { key: 'millsmess534', title: 'Mills Mess 534', label: 'Mills Mess (534)', autoPattern: true },
  {
    key: 'reversesync4',
    title: '4-Reverse Synchronous Fountain',
    label: 'Reverse sync fountain (4 balls)',
    autoPattern: true,
  },
  { key: 'box4b', title: '4-ball Box B', label: 'Stacked box (4 balls)', autoPattern: true },
  { key: 'box4c', title: '4-ball Box C', label: 'Box (4 balls)', autoPattern: true },
]

export const JL_PRESETS: Record<string, () => Preset> = Object.fromEntries(
  JL_SELECTION.map(({ key, title, label, autoPattern }) => [
    key,
    () => {
      const entry = jlHandsRaw.patterns.find((p) => p.title === title)
      if (!entry) throw new Error(`jl-hands.json is missing "${title}"`)
      const { fn, period } = jlHandsToChoreo(entry.jugglers[0].beats)
      const auto: Preset['auto'] = {}
      if (autoPattern) auto.pattern = entry.pattern
      if (entry.dwell !== undefined) auto.dwell = entry.dwell
      if (entry.bps !== undefined) auto.tempo = entry.bps
      const preset: Preset = {
        label,
        period,
        fn,
        note: `Juggling Lab hand layout${autoPattern ? ` for ${entry.pattern}` : ''} (basic_solo.jml)`,
      }
      if (Object.keys(auto).length > 0) preset.auto = auto
      return preset
    },
  ]),
)

// Presets from the patterns Juggling Lab writes event by event (JML,
// data/jl-jml.json, written by data/extract-jl-jml.mjs): hands moved where
// a hands= table cannot put them, each for its own pattern. jmlToChoreo
// fits the events onto the pattern's beats and gives its tempo and dwell.
// Selected as the hands= tables are: each runs its own pattern without
// warnings. Exchange is the Library of Juggling's Pendulum Drop. The
// claw modifier does what Clawing 423 and Clawed box did.
const JML_SELECTION: { key: string; title: string; label: string }[] = [
  { key: 'exchange', title: 'Exchange (Pendulum,Drop)', label: 'Exchange (pendulum drop)' },
  { key: 'martin', title: 'Martin', label: "Martin's one-up" },
]

export const JML_PRESETS: Record<string, () => Preset> = Object.fromEntries(
  JML_SELECTION.map(({ key, title, label }) => [
    key,
    () => {
      const entry = jlJmlRaw.patterns.find((p) => p.title === title)
      if (!entry) throw new Error(`jl-jml.json is missing "${title}"`)
      const { doc, tempo, dwell } = jmlToChoreo(parseJml(entry.jml), entry.pattern)
      const preset: Preset = {
        label,
        period: doc.period,
        fn: choreoFromEvents(doc),
        note: `Juggling Lab pattern for ${entry.pattern}, moved event by event (${entry.file})`,
        auto: { pattern: entry.pattern, dwell, tempo },
      }
      return preset
    },
  ]),
)
