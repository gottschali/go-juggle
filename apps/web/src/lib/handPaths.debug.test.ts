import {
  buildSim,
  dwellPctToBeats,
  handPaths,
  handPathSvg,
  PATH_VIEWS,
  simInputFromLadder,
  type PathView,
} from '@gojuggle/animator-core'
import { specFor } from '@gojuggle/animator-presets'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'vitest'
import animations from '../../../../internal/builtin/data/libraryofjuggling-animation.json' with { type: 'json' }
import loj from '../../../../internal/builtin/data/libraryofjuggling.json' with { type: 'json' }
import { fetchLadder } from '../api/siteswap'
import type { TrickAnimation } from '../api/types'
import { fromTrickAnimation, movementOf, throwStylesOf } from './animatorSettings'

// Writes the hands' paths (animator-core's handPathSvg, what the review
// story's HandPathPlot draws) to SVG files, for debugging the animator
// without a browser. Skipped unless HAND_PATHS names what to draw, comma
// separated: a Library of Juggling trick by slug (3balltricks/BostonMess),
// or a pattern with a preset (531:millsmess). HAND_PATHS_VIEWS picks the
// views (front,top,side; front by default) and HAND_PATHS_OUT the folder
// (.hand-paths at the repository's root by default, which git ignores):
//
//   HAND_PATHS=3balltricks/Box,441:millsmess pnpm exec vitest run src/lib/handPaths.debug.test.ts

const wanted = (process.env.HAND_PATHS ?? '').split(',').filter(Boolean)
const views = (process.env.HAND_PATHS_VIEWS ?? 'front')
  .split(',')
  .filter((v): v is PathView => (PATH_VIEWS as readonly string[]).includes(v))
const out = process.env.HAND_PATHS_OUT ?? join(import.meta.dirname, '../../../../.hand-paths')

const tricks = animations.tricks as Record<string, TrickAnimation>

describe.skipIf(wanted.length === 0)('hand paths to SVG', () => {
  it.each(wanted)('%s', async (name) => {
    const [pattern, animation]: [string, TrickAnimation] = name.includes(':')
      ? [name.split(':')[0], { preset: name.split(':')[1] }]
      : [loj.tricks.find((t) => t.slug === name)?.siteswap ?? '', tricks[name] ?? {}]
    if (!pattern) throw new Error(`no trick or pattern: ${name}`)
    const s = fromTrickAnimation(animation)
    const input = simInputFromLadder(await fetchLadder(pattern, 'full'))
    const { sim, warnings } = buildSim(input, {
      dwellBeats: dwellPctToBeats(s.dwellPct),
      spec: specFor(input, { choreo: movementOf(s), styles: throwStylesOf(s), rules: s.rules }),
      tempo: s.tempo,
    })
    mkdirSync(out, { recursive: true })
    const kinds = [...new Set(warnings.map((w) => w.kind))].join(', ') || 'no warnings'
    for (const view of views) {
      const file = join(out, `${name.replace(/[^\w.-]+/g, '_')}.${view}.svg`)
      const title = `${name} (${pattern}): ${kinds}`
      const paths = handPaths(sim, 1 / (s.tempo * (sim.unit ?? 1)))
      writeFileSync(file, handPathSvg(paths, { view, title }))
      console.log(file)
    }
  })
})
