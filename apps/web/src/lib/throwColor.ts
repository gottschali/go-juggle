// How the diagrams of a ladder (SiteswapDiagram, CausalDiagram) colour a throw.

import type { Ladder, LadderThrow } from '../api/types'
import { dangerColor, themeVar } from '../colors'
import { edgeColor } from '../graph/renderers/edgePath'
import type { ArcProblems } from './siteswapExplorer'
import { isDraftLadder } from './ladderDraft'
import { orbitColor, propColor } from './orbitColors'

/** What the throws of a diagram are told apart by. */
export type DiagramColorBy = 'orbit' | 'prop' | 'height' | 'none'

const NEUTRAL = 'var(--mantine-color-dimmed)'

export interface Coloring {
  colorBy: DiagramColorBy
  draft: boolean
  /** Sites whose throws clash, drawn in red whatever the colouring. */
  badSites: Set<number>
  period: number
  danger: string
}

export function throwColor(
  t: LadderThrow,
  { colorBy, draft, badSites, period, danger }: Coloring,
): string {
  if (badSites.has(t.beat % period)) return danger
  if (colorBy === 'prop') return draft ? orbitColor(t.orbit) : propColor(t.prop)
  if (colorBy === 'height') return edgeColor(t.height)
  if (colorBy === 'orbit') return orbitColor(t.orbit)
  return NEUTRAL
}

export function coloringOf(
  model: Ladder,
  colorBy: DiagramColorBy,
  problems?: Partial<ArcProblems>,
): Coloring {
  return {
    colorBy,
    draft: isDraftLadder(model),
    badSites: new Set(problems?.arcs ?? []),
    period: Math.max(1, model.period),
    danger: themeVar(dangerColor),
  }
}
