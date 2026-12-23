import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Ladder } from '../api/types'
import { layoutCausal } from '../lib/causalLayout'
import { formatBeats } from '../lib/polyrhythm'
import { throwToChar } from '../lib/siteswapNotation'
import { coloringOf, throwColor, type DiagramColorBy } from '../lib/throwColor'

export interface CausalDiagramProps {
  /** The throws to draw, the library's ladder (siteswapQueries.ladder). */
  model: Ladder
  /** What the arrows and nodes are coloured by, as on the ladder. Default orbit. */
  colorBy?: DiagramColorBy
  /** Draw the pattern going on forever: arrows come in on the left and run on to the right, fading out. Takes the model's `incoming`. */
  endless?: boolean
  /** What the diagram shows, for a screen reader. */
  label?: string
}

const NODE_FILL = 'var(--mantine-color-body)'
const GHOST_FILL = 'var(--mantine-color-default)'
const NODE_TEXT = 'var(--mantine-color-text)'
const DIMMED = 'var(--mantine-color-dimmed)'
const AXIS = 'var(--mantine-color-default-border)'
const MONO = 'var(--mantine-font-family-monospace, ui-monospace, monospace)'
const FADE = 36

/**
 * A pattern as a causal diagram, the way passers often read it: a row per
 * juggler, a node per throw with its height, and an arrow from each throw to
 * the throw it causes, the one the catching hand makes to have room for the
 * prop. Arrows between the rows are passes, a loop is a hold (a 2) and an
 * arrow pointing back is a zip (a 1). Hovering a throw lights up its orbit.
 *
 * It draws the same Ladder as SiteswapDiagram, which shows where each throw
 * lands instead; SiteswapDiagramCard fetches it and switches between them.
 */
export function CausalDiagram({
  model,
  colorBy = 'orbit',
  endless = false,
  label,
}: CausalDiagramProps) {
  const { t } = useTranslation()
  const [hovered, setHovered] = useState<number | null>(null)
  const maskId = useId()
  const layout = layoutCausal(model, { endless })
  const coloring = coloringOf(model, colorBy)
  const r = layout.nodeRadius
  const ordered = [...layout.arrows].sort(
    (a, b) => Number(a.throw.orbit === hovered) - Number(b.throw.orbit === hovered),
  )
  const beats = [...new Set(layout.nodes.map((n) => n.beat))].sort((a, b) => a - b)

  return (
    <div style={{ overflowX: 'auto' }}>
      <svg
        width={layout.width}
        height={layout.height}
        role="img"
        aria-label={
          label ?? t('siteswap.diagram.causalDiagramNotation', { notation: model.notation })
        }
        style={{ display: 'block', margin: '0 auto', userSelect: 'none' }}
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
          {layout.rowY.map((y, row) => (
            <line
              key={`row-${row}`}
              x1={endless ? 0 : 24}
              y1={y}
              x2={endless ? layout.width : layout.width - 12}
              y2={y}
              stroke={AXIS}
              strokeWidth="1"
              strokeDasharray="2 4"
            />
          ))}
          {ordered.map((a) => {
            const color = throwColor(a.throw, coloring)
            const lit = hovered === null || a.throw.orbit === hovered
            return (
              <g
                key={`arrow-${a.index}`}
                opacity={lit ? 1 : 0.18}
                onPointerEnter={() => setHovered(a.throw.orbit)}
              >
                <path d={a.path} fill="none" stroke="transparent" strokeWidth="12" />
                <path
                  d={a.path}
                  fill="none"
                  stroke={color}
                  strokeWidth={hovered === a.throw.orbit ? 3.2 : 2}
                />
                <polygon points={a.head} fill={color} />
              </g>
            )
          })}
          {layout.nodes.map((n) => {
            const first = n.throws[0]
            const color = first ? throwColor(first, coloring) : AXIS
            const lit = hovered === null || (first !== undefined && first.orbit === hovered)
            // a ghost is the pattern going on past the beats drawn: there but faint
            const opacity = (lit ? 1 : 0.35) * (n.ghost ? 0.45 : 1)
            return (
              <g
                key={`node-${n.key}`}
                opacity={opacity}
                onPointerEnter={first ? () => setHovered(first.orbit) : undefined}
              >
                {first ? (
                  <>
                    <circle
                      cx={n.at.x}
                      cy={n.at.y}
                      r={r}
                      fill={NODE_FILL}
                      stroke={color}
                      strokeWidth="2"
                      strokeDasharray={n.ghost ? '3 2' : undefined}
                    />
                    <text
                      aria-hidden="true"
                      x={n.at.x}
                      y={n.at.y + 4.5}
                      textAnchor="middle"
                      fontFamily={MONO}
                      fontSize={n.throws.length > 1 ? 10 : 13}
                      fontWeight="700"
                      fill={NODE_TEXT}
                    >
                      {n.throws.map((th) => th.label ?? throwToChar(th.height)).join('')}
                    </text>
                  </>
                ) : (
                  <circle
                    cx={n.at.x}
                    cy={n.at.y}
                    r={4}
                    fill={n.ghost ? GHOST_FILL : NODE_FILL}
                    stroke={AXIS}
                  />
                )}
                <text
                  aria-hidden="true"
                  x={n.letterAt.x}
                  y={n.letterAt.y}
                  textAnchor="middle"
                  fontFamily={MONO}
                  fontSize="9"
                  fill={DIMMED}
                >
                  {n.hand % 2 === 0 ? 'R' : 'L'}
                </text>
              </g>
            )
          })}
        </g>
        {model.jugglers > 1
          ? layout.rowY.map((y, row) => (
              <text
                key={`name-${row}`}
                x={4}
                y={y + 4}
                fontFamily={MONO}
                fontSize="11"
                fontWeight="700"
                fill={DIMMED}
              >
                {String.fromCharCode(65 + row)}
              </text>
            ))
          : null}
        {beats.map((beat) => (
          <text
            key={`number-${beat}`}
            x={layout.xOf(beat)}
            y={layout.numbersY}
            textAnchor="middle"
            fontFamily={MONO}
            fontSize="9"
            fill={DIMMED}
            opacity={beat >= 0 && beat < model.beats ? 1 : 0.45}
          >
            {formatBeats(
              model.period > 0 ? ((beat % model.period) + model.period) % model.period : beat,
              model.unit,
            )}
          </text>
        ))}
      </svg>
    </div>
  )
}
