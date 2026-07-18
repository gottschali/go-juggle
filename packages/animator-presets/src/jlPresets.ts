import type { Preset } from '@gojuggle/animator-core'
import { jlHandsToChoreo } from '@gojuggle/jif-io'
import { jlHandsRaw } from './jlHands'

// Curated presets built from the Juggling Lab hand-layout tables (M4:
// community-validated coordinates replacing the M2 prototype's untuned
// approximations). Selection by exact title from jl-hands.json; the rest of
// the 123 tables stay data-only until someone curates more. `autoPattern`
// marks tables authored for one specific siteswap (like the hand-rolled
// `factory` preset) -- generic styles (Mills mess, windmill, tennis) apply
// to any pattern instead. JL `bps` maps to our tempo (both beats/second)
// and JL `dwell` is already in beats.
const JL_SELECTION: {
  key: string
  title: string
  label: string
  autoPattern?: boolean
  note?: string
}[] = [
  {
    key: 'millsmess',
    title: 'Standard Mills Mess',
    label: 'Mills mess',
    note: 'Juggling Lab hand layout (basic_solo.jml)',
  },
  {
    key: 'windmill',
    title: 'False Shower (Windmill)',
    label: 'Windmill (false shower)',
    note: 'Juggling Lab hand layout (basic_solo.jml)',
  },
  {
    key: 'tennis',
    title: "Juggler's Tennis",
    label: "Juggler's tennis",
    note: 'Juggling Lab hand layout (basic_solo.jml)',
  },
  {
    key: 'machine',
    title: 'Robot (Machine,Factory)',
    label: 'The machine (robot)',
    autoPattern: true,
    note: 'Juggling Lab hand layout for 242334 (basic_solo.jml)',
  },
  {
    key: 'burkes',
    title: "Burke's Barrage",
    label: "Burke's barrage",
    autoPattern: true,
    note: 'Juggling Lab hand layout for 423 (basic_solo.jml)',
  },
  {
    key: 'rubensteins',
    title: "Rubenstein's Revenge",
    label: "Rubenstein's revenge",
    autoPattern: true,
    note: 'Juggling Lab hand layout for 35223 (basic_solo.jml)',
  },
]

export const JL_PRESETS: Record<string, Preset> = Object.fromEntries(
  JL_SELECTION.map(({ key, title, label, autoPattern, note }) => {
    const entry = jlHandsRaw.patterns.find((p) => p.title === title)
    if (!entry) throw new Error(`jl-hands.json is missing "${title}"`)
    const { fn, period } = jlHandsToChoreo(entry.jugglers[0].beats)
    const auto: Preset['auto'] = {}
    if (autoPattern) auto.pattern = entry.pattern
    if (entry.dwell !== undefined) auto.dwell = entry.dwell
    if (entry.bps !== undefined) auto.tempo = entry.bps
    const preset: Preset = { label, period, fn }
    if (note) preset.note = note
    if (Object.keys(auto).length > 0) preset.auto = auto
    return [key, preset]
  }),
)
