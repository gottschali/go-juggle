import { dangerColor, themeVar } from '../colors'
import { edgeColor } from '../graph/renderers/edgePath'
import { propColorsOf } from '../lib/jugglingGraph'
import { orbitColor, propColor } from '../lib/orbitColors'
import { orbitsOf, type ArcProblems } from '../lib/siteswapExplorer'
import type { SwapAnimation } from './PermutationCircle'

export type ArcColorMode = 'orbit' | 'prop' | 'height'

interface SiteswapArcTimelineProps {
  /** Throw heights for one period. */
  throws: number[]
  /** Ordered picked sites (at most two), highlighted with their pick order. */
  selection?: number[]
  /** When set, sites are clickable; omit for a read-only view. */
  onPickSite?: (site: number) => void
  anim?: SwapAnimation | null
  /** Animation progress in [0, 1]. */
  animT?: number
  /** How many repetitions of the period to draw. Default 1. */
  periods?: number
  /**
   * How to color each arc/beat:
   * - "orbit": the landing permutation's cycle (site orbit) - the default.
   *   A single-orbit pattern like 741 draws every arc the same color.
   * - "prop": individual prop identity. Only distinguishes props that share
   *   an orbit when `periods` is high enough to show more than one of them.
   * - "height": throw height, using the same palette as the state graph.
   */
  colorBy?: ArcColorMode
  /** Mark arcs that collide and beats with nothing to throw, for a pattern or a run that went wrong. */
  problems?: Partial<ArcProblems>
  /** Label the beats from this number on, instead of by their site in the period. */
  firstBeat?: number
}

const UNIT = 38
const MARGIN = 26
const BASE = 210
const HEIGHT_UNIT = 17
const MAX_ARC = 188
const SVG_HEIGHT = 250

const NODE_FILL = 'var(--mantine-color-body)'
const GHOST_FILL = 'var(--mantine-color-default)'
const DIMMED = 'var(--mantine-color-dimmed)'
const AXIS = 'var(--mantine-color-default-border)'
const MONO = 'var(--mantine-font-family-monospace, ui-monospace, monospace)'

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/**
 * A vanilla siteswap on a time axis, each throw drawn as an arc from its beat
 * to its landing beat. The single-axis sibling of the ladder diagram;
 * landings past the shown beats appear as ghost beats of the next repetition.
 */
export function SiteswapArcTimeline({
  throws,
  selection = [],
  onPickSite,
  anim = null,
  animT = 0,
  periods = 1,
  colorBy = 'orbit',
  problems,
  firstBeat,
}: SiteswapArcTimelineProps) {
  const period = throws.length
  const totalBeats = period * Math.max(1, periods)
  const { beatOrbit } = orbitsOf(throws)
  const interactive = onPickSite !== undefined
  const badArcs = new Set(problems?.arcs ?? [])
  const emptyBeats = new Set(problems?.empty ?? [])
  const danger = themeVar(dangerColor)

  // During a swap animation the two arcs morph between old and new height.
  const displayHeight = (beat: number) => {
    const site = beat % period
    return anim ? lerp(anim.fromThrows[site], throws[site], animT) : throws[site]
  }

  const beats = Array.from({ length: totalBeats }, (_, i) => i)
  const landings = beats.map((beat) => beat + displayHeight(beat))
  const clashBeats = new Set(landings.filter((_, beat) => badArcs.has(beat % period)))
  const span = Math.max(totalBeats, ...landings) + 1
  const width = MARGIN * 2 + (span - 1) * UNIT
  const xOf = (beat: number) => MARGIN + beat * UNIT

  const propColors = colorBy === 'prop' ? propColorsOf(throws, totalBeats) : null
  const colorOf = (beat: number): string => {
    const site = beat % period
    if (badArcs.has(site)) return danger
    if (colorBy === 'prop') return propColor(propColors![beat])
    if (colorBy === 'height') return edgeColor(throws[site])
    return orbitColor(beatOrbit[site])
  }

  return (
    <div style={{ overflowX: 'auto' }}>
      <svg
        width={Math.max(width, 300)}
        height={SVG_HEIGHT}
        style={{ display: 'block', margin: '0 auto', userSelect: 'none' }}
      >
        <line
          x1={MARGIN - 6}
          y1={BASE}
          x2={width - MARGIN + 6}
          y2={BASE}
          stroke={AXIS}
          strokeWidth="1.5"
        />
        {beats.map((beat) => {
          const value = displayHeight(beat)
          if (value <= 0) return null
          const x1 = xOf(beat)
          const x2 = xOf(beat + value)
          const arcHeight = Math.min(MAX_ARC, value * HEIGHT_UNIT + 6)
          const mid = (x1 + x2) / 2
          const color = colorOf(beat)
          const path = `M ${x1} ${BASE} Q ${mid} ${BASE - 2 * arcHeight} ${x2} ${BASE}`
          return (
            <g key={`arc-${beat}`}>
              <path d={path} fill="none" stroke={color} strokeWidth="2.2" opacity="0.9" />
              <text
                x={mid}
                y={BASE - arcHeight - 5}
                textAnchor="middle"
                fontFamily={MONO}
                fontSize="12"
                fontWeight="700"
                fill={color}
              >
                {Math.round(value)}
              </text>
            </g>
          )
        })}
        {Array.from({ length: span }).map((_, beat) => {
          const real = beat < totalBeats
          const site = beat % period
          const empty = real && emptyBeats.has(site)
          const clash = clashBeats.has(beat)
          const color = empty || clash ? danger : real ? colorOf(beat) : AXIS
          const order = selection.indexOf(site)
          const selected = real && order !== -1
          return (
            <g
              key={`beat-${beat}`}
              onClick={interactive && real ? () => onPickSite(site) : undefined}
              style={interactive && real ? { cursor: 'pointer' } : undefined}
            >
              <circle
                cx={xOf(beat)}
                cy={BASE}
                r={real ? 8 : 4}
                fill={selected ? color : real ? NODE_FILL : GHOST_FILL}
                stroke={color}
                strokeWidth={selected || clash ? 3 : real ? 2 : 1}
                strokeDasharray={empty ? '3 2' : undefined}
              />
              {empty ? (
                <text
                  x={xOf(beat)}
                  y={BASE + 4}
                  textAnchor="middle"
                  fontFamily={MONO}
                  fontSize="11"
                  fontWeight="700"
                  fill={danger}
                >
                  ?
                </text>
              ) : null}
              <text
                x={xOf(beat)}
                y={BASE + 20}
                textAnchor="middle"
                fontFamily={MONO}
                fontSize="9"
                fill={DIMMED}
              >
                {firstBeat === undefined ? site : firstBeat + beat}
              </text>
              {selected ? (
                <text
                  x={xOf(beat)}
                  y={BASE + 33}
                  textAnchor="middle"
                  fontFamily={MONO}
                  fontSize="10"
                  fontWeight="700"
                  fill={color}
                >
                  #{order + 1}
                </text>
              ) : null}
            </g>
          )
        })}
      </svg>
    </div>
  )
}
