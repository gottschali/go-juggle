import { useState } from 'react'
import { dangerColor, themeVar } from '../colors'
import { edgeColor } from '../graph/renderers/edgePath'
import type { Ladder } from '../api/types'
import { orbitColor, propColor } from '../lib/orbitColors'
import { isDraftLadder } from '../lib/ladderDraft'
import { layoutLadder, type DiagramHands, type PlacedThrow } from '../lib/ladderLayout'
import { throwToChar } from '../lib/siteswapNotation'
import type { ArcProblems } from '../lib/siteswapExplorer'
import type { SwapAnimation } from './PermutationCircle'

/** What the throws of a diagram are told apart by. */
export type DiagramColorBy = 'orbit' | 'prop' | 'height' | 'none'

export interface SiteswapDiagramProps {
  /** The throws to draw: the library's ladder, or a draft made from heights (see draftLadder). */
  model: Ladder
  /** Rows per juggler: 1 is a single axis with arcs over it, 2 a ladder with a row for each hand. Default 2. */
  hands?: DiagramHands
  /**
   * How to colour each throw:
   * - "orbit" (default): the site orbit, the cycle of the landing permutation. A
   *   pattern like 741 has one orbit, so all its throws look alike.
   * - "prop": the individual prop, which tells apart the props that share an
   *   orbit. A draft has no props, so it shows its orbits.
   * - "height": the throw height, in the state graph's palette.
   */
  colorBy?: DiagramColorBy
  /** Ordered picked sites (at most two), marked with their pick order. */
  selection?: number[]
  /** When set, the beats are clickable; omit for a read-only view. */
  onPickSite?: (site: number) => void
  /** Animation of a landing-site swap: the arcs glide between the old and new heights (one row only). */
  anim?: SwapAnimation | null
  /** Animation progress in [0, 1]. */
  animT?: number
  /** Mark throws that land together and beats with nothing to throw, for a pattern that went wrong. */
  problems?: Partial<ArcProblems>
  /** Number the beats from this one on, instead of by their site in the period. */
  firstBeat?: number
  /** What the diagram shows, for a screen reader. */
  label?: string
}

const NODE_FILL = 'var(--mantine-color-body)'
const GHOST_FILL = 'var(--mantine-color-default)'
const DIMMED = 'var(--mantine-color-dimmed)'
const AXIS = 'var(--mantine-color-default-border)'
const NEUTRAL = 'var(--mantine-color-dimmed)'
const MONO = 'var(--mantine-font-family-monospace, ui-monospace, monospace)'

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** A row's name in the margin: R and L for the hands, the juggler's number among several. */
function rowName(line: number, hands: DiagramHands, jugglers: number): string {
  const juggler = hands === 2 ? Math.floor(line / 2) : line
  const side = hands === 2 ? (line % 2 === 0 ? 'R' : 'L') : ''
  return jugglers > 1 ? `${side}${juggler + 1}` : side
}

/**
 * A siteswap's throws over some beats: the hands as rows, a beat per column
 * and every throw an arc or a line from its beat to its landing, coloured by
 * what the throw belongs to. One row is a single axis (all throws arcs over
 * it), two a ladder with a row for each hand. Hovering a throw or beat
 * lights up its whole site orbit, so the throws that follow one another
 * stand out even when they are far apart; landings past the beats shown
 * appear as ghost beats of the repetition after.
 *
 * It draws a ladder it is given, from the Go library (via siteswapQueries.ladder)
 * or from throw heights (draftLadder, for a pattern being edited that need not
 * be valid), and does not fetch. SiteswapDiagramWithControls does, with the
 * controls for what it shows.
 */
export function SiteswapDiagram({
  model,
  hands = 2,
  colorBy = 'orbit',
  selection = [],
  onPickSite,
  anim = null,
  animT = 0,
  problems,
  firstBeat,
  label,
}: SiteswapDiagramProps) {
  const [hovered, setHovered] = useState<number | null>(null)
  const interactive = onPickSite !== undefined
  const draft = isDraftLadder(model)
  const period = Math.max(1, model.period)
  const badSites = new Set(problems?.arcs ?? [])
  const emptySites = new Set(problems?.empty ?? [])
  const danger = themeVar(dangerColor)

  // During a swap animation the two arcs morph between old and new height.
  const animated = anim !== null && hands === 1
  const layout = layoutLadder(model, hands, {
    heightOf: (t) => {
      const site = t.beat % period
      return animated ? lerp(anim.fromThrows[site], t.height, animT) : t.height
    },
  })

  const clashBeats = new Set(
    layout.throws
      .filter((p) => badSites.has(p.throw.beat % period))
      .map((p) => Math.round(p.throw.beat + p.height)),
  )

  const colorOf = (p: PlacedThrow): string => {
    const t = p.throw
    if (badSites.has(t.beat % period)) return danger
    if (colorBy === 'prop') return draft ? orbitColor(t.orbit) : propColor(t.prop)
    if (colorBy === 'height') return edgeColor(t.height)
    if (colorBy === 'orbit') return orbitColor(t.orbit)
    return NEUTRAL
  }

  // the highlighted orbit last, so it lies over the rest
  const ordered = [...layout.throws].sort(
    (a, b) => Number(a.throw.orbit === hovered) - Number(b.throw.orbit === hovered),
  )
  const beatsShown = [...new Set(layout.nodes.map((n) => n.beat))]
  const lastBeat = Math.max(...beatsShown, 0)

  return (
    <div style={{ overflowX: 'auto' }}>
      <svg
        width={layout.width}
        height={layout.height}
        role={interactive ? 'group' : 'img'}
        aria-label={label ?? `Ladder diagram of ${model.notation}`}
        style={{ display: 'block', margin: '0 auto', userSelect: 'none' }}
        onPointerLeave={() => setHovered(null)}
      >
        {layout.lineY.map((y, line) => (
          <g key={`row-${line}`}>
            <line x1={20} y1={y} x2={layout.width - 20} y2={y} stroke={AXIS} strokeWidth="1.5" />
            <text x={4} y={y + 4} fontFamily={MONO} fontSize="10" fill={DIMMED}>
              {rowName(line, hands, model.jugglers)}
            </text>
          </g>
        ))}
        {ordered.map((p) => {
          const t = p.throw
          const color = colorOf(p)
          const lit = hovered === null || t.orbit === hovered
          const mid = { x: (p.from.x + p.to.x) / 2, y: (p.from.y + p.to.y) / 2 }
          const sign = p.shape === 'arc-below' ? 1 : -1
          const path =
            p.shape === 'cross'
              ? `M ${p.from.x} ${p.from.y} L ${p.to.x} ${p.to.y}`
              : `M ${p.from.x} ${p.from.y} Q ${mid.x} ${p.from.y + sign * 2 * p.rise} ${p.to.x} ${p.to.y}`
          const labelY =
            p.shape === 'cross' ? mid.y - 4 : p.from.y + sign * p.rise + (sign < 0 ? -5 : 13)
          return (
            <g
              key={`throw-${p.index}`}
              opacity={lit ? 1 : 0.18}
              onPointerEnter={() => setHovered(t.orbit)}
            >
              <path d={path} fill="none" stroke="transparent" strokeWidth="14" />
              <path
                d={path}
                fill="none"
                stroke={color}
                strokeWidth={hovered === t.orbit ? 3.6 : 2.2}
                opacity={0.9}
              />
              <text
                x={mid.x}
                y={labelY}
                textAnchor="middle"
                fontFamily={MONO}
                fontSize="12"
                fontWeight="700"
                fill={color}
                stroke="var(--mantine-color-body)"
                strokeWidth="3"
                paintOrder="stroke"
              >
                {throwToChar(Math.round(p.height))}
              </text>
            </g>
          )
        })}
        {layout.nodes.map((n) => {
          const site = n.site
          const empty = !n.ghost && emptySites.has(site)
          const clash = clashBeats.has(n.beat)
          const placed = n.throw && layout.throws.find((p) => p.throw === n.throw)
          const color = empty || clash ? danger : placed ? colorOf(placed) : AXIS
          const order = selection.indexOf(site)
          const selected = !n.ghost && order !== -1
          const lit = hovered === null || n.throw?.orbit === hovered
          const pick = interactive && !n.ghost ? () => onPickSite(site) : undefined
          return (
            <g
              key={`node-${n.key}`}
              opacity={lit ? 1 : 0.35}
              onClick={pick}
              onPointerEnter={n.throw ? () => setHovered(n.throw!.orbit) : undefined}
              style={pick ? { cursor: 'pointer' } : undefined}
              role={pick ? 'button' : undefined}
              tabIndex={pick ? 0 : undefined}
              aria-label={pick ? `Beat ${site + 1}` : undefined}
              onKeyDown={
                pick
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        pick()
                      }
                    }
                  : undefined
              }
            >
              <circle
                cx={n.at.x}
                cy={n.at.y}
                r={n.ghost ? 4 : n.throw || empty ? 8 : 5}
                fill={selected ? color : n.ghost ? GHOST_FILL : NODE_FILL}
                stroke={color}
                strokeWidth={selected || clash ? 3 : n.ghost ? 1 : 2}
                strokeDasharray={empty ? '3 2' : undefined}
              />
              {empty ? (
                <text
                  x={n.at.x}
                  y={n.at.y + 4}
                  textAnchor="middle"
                  fontFamily={MONO}
                  fontSize="11"
                  fontWeight="700"
                  fill={danger}
                >
                  ?
                </text>
              ) : null}
            </g>
          )
        })}
        {beatsShown.map((beat) => {
          const x = layout.nodes.find((n) => n.beat === beat)!.at.x
          const site = model.period > 0 ? beat % model.period : beat
          const order = beat <= lastBeat && beat < model.beats ? selection.indexOf(site) : -1
          return (
            <g key={`number-${beat}`}>
              <text
                x={x}
                y={layout.numbersY}
                textAnchor="middle"
                fontFamily={MONO}
                fontSize="9"
                fill={DIMMED}
              >
                {firstBeat === undefined ? site : firstBeat + beat}
              </text>
              {order !== -1 ? (
                <text
                  x={x}
                  y={layout.numbersY + 13}
                  textAnchor="middle"
                  fontFamily={MONO}
                  fontSize="10"
                  fontWeight="700"
                  fill={NEUTRAL}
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
