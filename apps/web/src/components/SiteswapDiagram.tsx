import { useId, useState } from 'react'
import { dangerColor, themeVar } from '../colors'
import { edgeColor } from '../graph/renderers/edgePath'
import type { Ladder, LadderThrow } from '../api/types'
import { orbitColor, propColor } from '../lib/orbitColors'
import { isDraftLadder } from '../lib/ladderDraft'
import {
  BEAT_WIDTH,
  layoutCircle,
  layoutLadder,
  slideBeatOffset,
  slidHeight,
  stateAt,
  type DiagramHands,
  type LadderSlide,
  type Point,
} from '../lib/ladderLayout'
import { formatBeats } from '../lib/polyrhythm'
import { throwToChar } from '../lib/siteswapNotation'
import type { ArcProblems } from '../lib/siteswapExplorer'
import { useTranslation } from 'react-i18next'

/**
 * Animation of a landing-site swap: the arrows of `from` and `to` glide from
 * their old landing sites to the swapped ones. `fromThrows` is the pattern
 * before the swap; the diagram computes the old landing positions from it.
 */
export interface SwapAnimation {
  from: number
  to: number
  fromThrows: number[]
  /** Changing key restarts the animation. */
  key: string
}

/** What the throws of a diagram are told apart by. */
export type DiagramColorBy = 'orbit' | 'prop' | 'height' | 'none'

/** The shape the beats are laid out in. */
export type DiagramShape = 'line' | 'circle'

export interface SiteswapDiagramProps {
  /** The throws to draw: the library's ladder, or a draft made from heights (see draftLadder). */
  model: Ladder
  /**
   * "line" (default) puts the beats in a row left to right. "circle" wraps the
   * ladder around: the beats go once round, a throw past the last lands on the
   * first again, and each hand is a ring. With a whole number of periods that
   * is the permutation circle.
   */
  shape?: DiagramShape
  /** Rows per juggler: 1 is a single axis with arcs over it, 2 a ladder with a row for each hand (rings, on a circle). Default 2. */
  hands?: DiagramHands
  /**
   * Draw the pattern as going on forever (line only): the throws made before the
   * first beat come in from the left and those landing after the last run on to
   * the right, both fading out at the edges. Takes the model's `incoming`.
   */
  endless?: boolean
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
  /** The widest a circle grows, in pixels. Default 330. */
  maxWidth?: number
  /** Move one hand along the time axis of a solo ladder. */
  slide?: LadderSlide
  /** Start-aligned ladders put beat zero at the same position for comparison. */
  align?: 'start' | 'center'
}

const NODE_FILL = 'var(--mantine-color-body)'
const GHOST_FILL = 'var(--mantine-color-default)'
const DIMMED = 'var(--mantine-color-dimmed)'
const AXIS = 'var(--mantine-color-default-border)'
const NEUTRAL = 'var(--mantine-color-dimmed)'
const MONO = 'var(--mantine-font-family-monospace, ui-monospace, monospace)'

/** How far in from the edges an endless diagram fades out, in pixels. */
const FADE = 36

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Where to write the height of a line from one row to another: along it from its start, to its upper side. */
function crossingLabel(from: Point, to: Point): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
  const ux = (to.x - from.x) / length
  const uy = (to.y - from.y) / length
  const along = Math.min(28, length * 0.35)
  // the side of the line that faces up, so the label does not hang over the row it goes to
  const side = ux >= 0 ? -1 : 1
  return {
    x: from.x + ux * along + side * -uy * 9,
    y: from.y + uy * along + side * ux * 9 + 4,
  }
}

/** A row's name in the margin: R and L for the hands, the juggler's number among several. */
function rowName(line: number, hands: DiagramHands, jugglers: number): string {
  const juggler = hands === 2 ? Math.floor(line / 2) : line
  const side = hands === 2 ? (line % 2 === 0 ? 'R' : 'L') : ''
  return jugglers > 1 ? `${side}${juggler + 1}` : side
}

interface Coloring {
  colorBy: DiagramColorBy
  draft: boolean
  /** Sites whose throws clash, drawn in red whatever the colouring. */
  badSites: Set<number>
  period: number
  danger: string
}

function throwColor(
  t: LadderThrow,
  { colorBy, draft, badSites, period, danger }: Coloring,
): string {
  if (badSites.has(t.beat % period)) return danger
  if (colorBy === 'prop') return draft ? orbitColor(t.orbit) : propColor(t.prop)
  if (colorBy === 'height') return edgeColor(t.height)
  if (colorBy === 'orbit') return orbitColor(t.orbit)
  return NEUTRAL
}

function coloringOf(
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

/**
 * A siteswap's throws over some beats: the hands as rows, a beat per column
 * and every throw an arc or a line from its beat to its landing, coloured by
 * what the throw belongs to. One row is a single axis (all throws arcs over
 * it), two a ladder with a row for each hand. Hovering a throw or beat
 * lights up its whole site orbit, so the throws that follow one another
 * stand out even when they are far apart; landings past the beats shown
 * appear as ghost beats of the repetition after, or run on past the edge
 * when it is `endless`. As a `circle` the same throws are arrows between the
 * beats on a ring.
 *
 * It draws a ladder it is given, from the Go library (via siteswapQueries.ladder)
 * or from throw heights (draftLadder, for a pattern being edited that need not
 * be valid), and does not fetch. SiteswapDiagramCard does, with the controls
 * for what it shows.
 */
export function SiteswapDiagram(props: SiteswapDiagramProps) {
  return props.shape === 'circle' ? <CircleDiagram {...props} /> : <LineDiagram {...props} />
}

function LineDiagram({
  model,
  hands = 2,
  endless = false,
  colorBy = 'orbit',
  selection = [],
  onPickSite,
  anim = null,
  animT = 0,
  problems,
  firstBeat,
  label,
  slide,
  align = 'center',
}: SiteswapDiagramProps) {
  const { t } = useTranslation()
  const [hovered, setHovered] = useState<number | null>(null)
  const [hoveredBeat, setHoveredBeat] = useState<number | null>(null)
  const interactive = onPickSite !== undefined
  const period = Math.max(1, model.period)
  const badSites = new Set(problems?.arcs ?? [])
  const emptySites = new Set(problems?.empty ?? [])
  const coloring = coloringOf(model, colorBy, problems)
  const { danger } = coloring
  const maskId = useId()

  // During a swap animation the two arcs morph between old and new height.
  const animated = anim !== null && hands === 1
  const layout = layoutLadder(model, hands, {
    endless,
    slide,
    heightOf: (t) => {
      const site = ((t.beat % period) + period) % period
      return animated ? lerp(anim.fromThrows[site], t.height, animT) : t.height
    },
  })

  const clashBeats = new Set(
    layout.throws
      .filter((p) => badSites.has(p.throw.beat % period))
      .map((p) => Math.round(p.throw.beat + p.height)),
  )

  const colorOf = (p: { throw: LadderThrow }) =>
    slide && slidHeight(p.throw, slide.hand, model.step) === 0
      ? danger
      : throwColor(p.throw, coloring)

  // pointing at a beat's number lights up what is in the air then, and names the state
  const beatState = hoveredBeat !== null ? stateAt(model, hoveredBeat) : null
  const inAirNow = beatState ? new Set(beatState.inAir) : null

  // the highlighted orbit last, so it lies over the rest
  const ordered = [...layout.throws].sort(
    (a, b) => Number(a.throw.orbit === hovered) - Number(b.throw.orbit === hovered),
  )
  const beatsShown =
    layout.ruler ??
    [...new Map(layout.nodes.map((n) => [n.beat, n.at.x]))].map(([beat, x]) => ({ beat, x }))

  return (
    <div style={{ overflowX: 'auto' }}>
      <svg
        width={layout.width}
        height={layout.height}
        role={interactive ? 'group' : 'img'}
        aria-label={
          label ??
          t('ui.ladderDiagramOfNotation', 'Ladder diagram of {{notation}}', {
            notation: model.notation,
          })
        }
        style={{
          display: 'block',
          margin: align === 'center' ? '0 auto' : undefined,
          userSelect: 'none',
        }}
        onPointerLeave={() => setHovered(null)}
      >
        {endless ? (
          <defs>
            <linearGradient
              id={`${maskId}-fade`}
              gradientUnits="userSpaceOnUse"
              x1="0"
              x2={layout.width}
            >
              <stop offset="0" stopColor="black" />
              <stop offset={FADE / layout.width} stopColor="white" />
              <stop offset={1 - FADE / layout.width} stopColor="white" />
              <stop offset="1" stopColor="black" />
            </linearGradient>
            <mask
              id={maskId}
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              width={layout.width}
              height={layout.height}
            >
              <rect
                x="0"
                y="0"
                width={layout.width}
                height={layout.height}
                fill={`url(#${maskId}-fade)`}
              />
            </mask>
          </defs>
        ) : null}
        <g mask={endless ? `url(#${maskId})` : undefined}>
          {layout.lineY.map((y, line) => {
            const travel = line === slide?.hand ? slideBeatOffset(model.step) * BEAT_WIDTH : 0
            const offset = travel * (slide?.progress ?? 0)
            return (
              <line
                key={`row-${line}`}
                x1={endless ? 0 : Math.max(20, -travel) + offset}
                y1={y}
                x2={endless ? layout.width : layout.width - 20 - Math.max(0, travel) + offset}
                y2={y}
                stroke={AXIS}
                strokeWidth="1.5"
              />
            )
          })}
          {ordered.map((p) => {
            const t = p.throw
            const color = colorOf(p)
            const lit = inAirNow ? inAirNow.has(t) : hovered === null || t.orbit === hovered
            const mid = { x: (p.from.x + p.to.x) / 2, y: (p.from.y + p.to.y) / 2 }
            const sign = p.shape === 'arc-below' ? 1 : -1
            const path =
              p.shape === 'cross'
                ? `M ${p.from.x} ${p.from.y} L ${p.to.x} ${p.to.y}`
                : `M ${p.from.x} ${p.from.y} Q ${mid.x} ${p.from.y + sign * 2 * p.rise} ${p.to.x} ${p.to.y}`
            // Lines cross in the middle of the gap, so a crossing throw's height goes
            // beside the line just after the hand that throws it, where little else is.
            const label =
              p.shape === 'cross'
                ? crossingLabel(p.from, p.to)
                : { x: mid.x, y: p.from.y + sign * p.rise + (sign < 0 ? -5 : 13) }
            const height =
              slide?.progress === 1 ? slidHeight(t, slide.hand, model.step) : Math.round(p.height)
            const cross = slide?.progress === 1 && model.step === 1 && t.hand !== t.to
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
                  x={label.x}
                  y={label.y}
                  textAnchor="middle"
                  fontFamily={MONO}
                  fontSize="12"
                  fontWeight="700"
                  fill={color}
                  stroke="var(--mantine-color-body)"
                  strokeWidth="3"
                  paintOrder="stroke"
                >
                  {t.label ?? `${throwToChar(height)}${cross ? 'x' : ''}`}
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
                aria-label={
                  pick ? t('ui.beatSite', 'Beat {{site}}', { site: site + 1 }) : undefined
                }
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
                ) : n.props > 1 && !n.ghost ? (
                  // a multiplex: how many props leave or land here
                  <text
                    aria-hidden="true"
                    x={n.at.x}
                    y={n.at.y + 3.5}
                    textAnchor="middle"
                    fontFamily={MONO}
                    fontSize="10"
                    fontWeight="700"
                    fill={color}
                  >
                    {n.props}
                  </text>
                ) : null}
              </g>
            )
          })}
        </g>
        {layout.lineY.map((y, line) => (
          <text key={`name-${line}`} x={4} y={y + 4} fontFamily={MONO} fontSize="10" fill={DIMMED}>
            {rowName(line, hands, model.jugglers)}
          </text>
        ))}
        {beatsShown.map(({ beat, x }) => {
          const site = model.period > 0 ? beat % model.period : beat
          const order = beat < model.beats ? selection.indexOf(site) : -1
          return (
            <g
              key={`number-${beat}`}
              onPointerEnter={!slide && beat < model.beats ? () => setHoveredBeat(beat) : undefined}
              onPointerLeave={() => setHoveredBeat(null)}
            >
              {slide ? (
                <line
                  x1={x}
                  x2={x}
                  y1={layout.numbersY - 19}
                  y2={layout.numbersY - 12}
                  stroke={AXIS}
                />
              ) : null}
              <rect
                x={x - BEAT_WIDTH / 2}
                y={layout.numbersY - 12}
                width={BEAT_WIDTH}
                height={18}
                fill="transparent"
              />
              <text
                x={x}
                y={layout.numbersY}
                textAnchor="middle"
                fontFamily={MONO}
                fontSize="9"
                fill={DIMMED}
              >
                {firstBeat === undefined ? formatBeats(site, model.unit) : firstBeat + beat}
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
        {beatState && hoveredBeat !== null ? (
          <text
            x={Math.min(
              layout.width - 44,
              Math.max(44, layout.nodes.find((n) => n.beat === hoveredBeat)!.at.x),
            )}
            y={layout.numbersY + 28}
            textAnchor="middle"
            fontFamily={MONO}
            fontSize="11"
            fontWeight="700"
            fill="var(--mantine-color-text)"
          >
            {t('ui.stateText', 'state {{text}}', { text: beatState.text })}
          </text>
        ) : null}
      </svg>
    </div>
  )
}

const RING = 'var(--mantine-color-default-border)'
const NODE_TEXT = 'var(--mantine-color-text)'

/** The ladder wrapped around: beats on rings, a throw an arrow to where it lands. */
function CircleDiagram({
  model,
  hands = 2,
  colorBy = 'orbit',
  selection = [],
  onPickSite,
  anim = null,
  animT = 0,
  problems,
  label,
  maxWidth = 330,
}: SiteswapDiagramProps) {
  const { t } = useTranslation()
  const [hovered, setHovered] = useState<number | null>(null)
  const interactive = onPickSite !== undefined
  const coloring = coloringOf(model, colorBy, problems)
  const { period, danger } = coloring
  const emptySites = new Set(problems?.empty ?? [])

  // During a swap animation the two arrows glide between old and new landing.
  const layout = layoutCircle(model, hands, {
    heightOf: (t) => (anim ? lerp(anim.fromThrows[t.beat % period], t.height, animT) : t.height),
  })
  const heightsInside = layout.nodeRadius >= 11
  const ordered = [...layout.throws].sort(
    (a, b) => Number(a.throw.orbit === hovered) - Number(b.throw.orbit === hovered),
  )
  const outerRing = Math.min(...layout.nodes.map((n) => n.line))

  return (
    <svg
      viewBox={`0 0 ${layout.size} ${layout.size}`}
      role={interactive ? 'group' : 'img'}
      aria-label={
        label ??
        t('ui.permutationCircleOfNotation', 'Permutation circle of {{notation}}', {
          notation: model.notation,
        })
      }
      style={{ width: '100%', maxWidth, display: 'block', margin: '0 auto', userSelect: 'none' }}
      onPointerLeave={() => setHovered(null)}
    >
      {layout.rings.map((r, line) => (
        <circle
          key={`ring-${line}`}
          cx={layout.centre.x}
          cy={layout.centre.y}
          r={r}
          fill="none"
          stroke={RING}
          strokeWidth="1"
        />
      ))}
      {ordered.map((p) => {
        const t = p.throw
        const color = throwColor(t, coloring)
        const lit = hovered === null || t.orbit === hovered
        return (
          <g
            key={`arrow-${p.index}`}
            opacity={lit ? 1 : 0.18}
            onPointerEnter={() => setHovered(t.orbit)}
          >
            <path d={p.path} fill="none" stroke="transparent" strokeWidth="12" />
            <path
              d={p.path}
              fill="none"
              stroke={color}
              strokeWidth={hovered === t.orbit ? 3.4 : 2.2}
              opacity={0.92}
            />
            {p.head ? <polygon points={p.head} fill={color} /> : null}
            {heightsInside ? null : (
              <text
                x={p.labelAt.x}
                y={p.labelAt.y + 4}
                textAnchor="middle"
                fontFamily={MONO}
                fontSize="10"
                fontWeight="700"
                fill={color}
                stroke="var(--mantine-color-body)"
                strokeWidth="3"
                paintOrder="stroke"
              >
                {p.throw.label ?? throwToChar(Math.round(p.height))}
              </text>
            )}
          </g>
        )
      })}
      {layout.nodes.map((n) => {
        const site = n.site
        const empty = emptySites.has(site)
        const color = empty ? danger : n.throw ? throwColor(n.throw, coloring) : AXIS
        const order = selection.indexOf(site)
        const selected = order !== -1
        const lit = hovered === null || n.throw?.orbit === hovered
        const pick = interactive ? () => onPickSite(site) : undefined
        return (
          <g
            key={`node-${n.key}`}
            opacity={lit ? 1 : 0.35}
            onPointerEnter={n.throw ? () => setHovered(n.throw!.orbit) : undefined}
          >
            <circle
              cx={n.at.x}
              cy={n.at.y}
              r={layout.nodeRadius}
              fill={selected ? color : NODE_FILL}
              stroke={color}
              strokeWidth={selected ? 3 : 2}
              strokeDasharray={empty ? '3 2' : undefined}
            />
            {heightsInside ? (
              <text
                aria-hidden="true"
                x={n.at.x}
                y={n.at.y + 5}
                textAnchor="middle"
                fontFamily={MONO}
                fontSize="15"
                fontWeight="700"
                fill={selected ? NODE_FILL : NODE_TEXT}
              >
                {empty ? '?' : n.throws.map((t) => throwToChar(t.height)).join('')}
              </text>
            ) : null}
            {n.line === outerRing && layout.nodes.length <= 24 ? (
              <text
                aria-hidden="true"
                x={n.labelAt.x}
                y={n.labelAt.y + 3}
                textAnchor="middle"
                fontFamily={MONO}
                fontSize="9"
                fill={DIMMED}
              >
                {site}
              </text>
            ) : null}
            {selected ? (
              <text
                aria-hidden="true"
                x={n.at.x + layout.nodeRadius + 1}
                y={n.at.y - layout.nodeRadius + 2}
                textAnchor="middle"
                fontFamily={MONO}
                fontSize="11"
                fontWeight="700"
                fill={color}
              >
                {order + 1}
              </text>
            ) : null}
            {pick ? (
              // the button is its own element, with no text in it: the drawing's
              // numbers are what a sighted user reads, the label what is announced
              <circle
                cx={n.at.x}
                cy={n.at.y}
                r={layout.nodeRadius + 2}
                fill="transparent"
                style={{ cursor: 'pointer' }}
                role="button"
                tabIndex={0}
                aria-label={
                  n.throw
                    ? t('ui.beatSiteThrowToChar', 'Beat {{site}}, throw {{throwToChar}}', {
                        site: site + 1,
                        throwToChar: throwToChar(n.throw.height),
                      })
                    : t('ui.beatSite', 'Beat {{site}}', { site: site + 1 })
                }
                onClick={pick}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    pick()
                  }
                }}
              />
            ) : null}
          </g>
        )
      })}
    </svg>
  )
}
