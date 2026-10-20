import type { Preset } from '@gojuggle/animator-core'
import { jlHandsToChoreo } from '@gojuggle/jif-io'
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
  { key: 'halfshower', title: '3-Half Shower B', label: 'Half shower' },
  { key: 'windmill', title: 'False Shower (Windmill)', label: 'Windmill (false shower)' },
  { key: 'arches', title: 'Arches', label: 'Arches' },
  { key: 'millsmess', title: 'Standard Mills Mess', label: 'Mills mess' },
  { key: 'reversemills', title: 'Reverse Mills Mess', label: 'Reverse Mills mess' },
  { key: 'halfmess', title: 'Half Mess', label: 'Half mess' },
  { key: 'bostonmess', title: 'Boston Mess A', label: 'Boston mess' },
  {
    key: 'machine',
    title: 'Robot (Machine,Factory)',
    label: 'The machine (robot)',
    autoPattern: true,
  },
  { key: 'burkes', title: "Burke's Barrage", label: "Burke's barrage", autoPattern: true },
  {
    key: 'rubensteins',
    title: "Rubenstein's Revenge",
    label: "Rubenstein's revenge",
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
    label: "Burke's barrage (4 balls)",
    autoPattern: true,
  },
]

export const JL_PRESETS: Record<string, Preset> = Object.fromEntries(
  JL_SELECTION.map(({ key, title, label, autoPattern }) => {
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
    return [key, preset]
  }),
)
