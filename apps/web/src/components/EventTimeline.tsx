import { Box, Text } from '@mantine/core'
import { useEffect, useRef, type PointerEvent } from 'react'
import { animatorPropColors, warningColor } from '../colors'
import type { TimelineEvent, TimelineModel } from '../lib/eventTimeline'

const W = 1000
const LANE_H = 30
const AXIS_H = 18
const LEFT = 56

/**
 * The animation's events on a timeline: a row per hand, a block for each
 * time the hand holds a prop, labelled with what it throws at the block's
 * end (4x, 2T, [43]), and a playhead where the animation is. Clicking a
 * block selects it and puts the animation at its throw; clicking or
 * dragging elsewhere puts the animation there. It draws a TimelineModel
 * (lib/eventTimeline.ts, from the sim the animator built), so another
 * drawing of the same events can take its place. For the hands' paths in
 * space rather than in time, use HandPathPlot.
 */
export function EventTimeline({
  model,
  beatNow,
  onSeek,
  selected,
  onSelect,
  highlighted,
  marked,
}: {
  model: TimelineModel
  /** Where the animation is, in beats from its loop's start, read each frame; none for no playhead. */
  beatNow?: () => number | null
  /** Put the animation at a beat of its loop. */
  onSeek: (beat: number) => void
  selected?: string | null
  onSelect?: (event: TimelineEvent) => void
  /** Events to light, such as those a rule touches (ids of the model's events). */
  highlighted?: ReadonlySet<string>
  /** Events with a review remark (ids of the model's events), marked with a dot at their throw. */
  marked?: ReadonlySet<string>
}) {
  const height = AXIS_H + model.lanes.length * LANE_H + 6
  const x = (beat: number) => LEFT + (beat / model.length) * (W - LEFT - 8)
  const beatOf = (px: number) => ((px - LEFT) / (W - LEFT - 8)) * model.length
  const svgRef = useRef<SVGSVGElement>(null)
  const headRef = useRef<SVGLineElement>(null)
  const dragging = useRef(false)

  // the playhead follows the animation, moved each frame without a render
  useEffect(() => {
    if (!beatNow) return
    let raf = 0
    const tick = () => {
      raf = requestAnimationFrame(tick)
      const b = beatNow()
      const head = headRef.current
      if (!head) return
      head.style.visibility = b === null ? 'hidden' : 'visible'
      if (b !== null) {
        // the animation's loop is a whole number of the timeline's lengths
        const px = String(LEFT + ((b % model.length) / model.length) * (W - LEFT - 8))
        head.setAttribute('x1', px)
        head.setAttribute('x2', px)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [beatNow, model.length])

  const seekAt = (e: PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current
    if (!svg) return
    const r = svg.getBoundingClientRect()
    const beat = beatOf(((e.clientX - r.left) / r.width) * W)
    onSeek(Math.min(model.length, Math.max(0, beat)))
  }

  // a tick on every beat of the pattern, a label every few so they don't crowd
  const beats = Math.round(model.length / model.unit)
  const every = Math.max(1, Math.ceil(beats / 24))
  const ticks = Array.from({ length: beats + 1 }, (_, i) => i)

  return (
    <Box>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${height}`}
        width="100%"
        role="img"
        aria-label="The animation's events by hand"
        style={{ display: 'block', touchAction: 'none', cursor: 'pointer', userSelect: 'none' }}
        onPointerDown={(e) => {
          dragging.current = true
          e.currentTarget.setPointerCapture(e.pointerId)
          seekAt(e)
        }}
        onPointerMove={(e) => dragging.current && seekAt(e)}
        onPointerUp={() => (dragging.current = false)}
      >
        <g fontSize="11" fill="var(--mantine-color-dimmed)">
          {ticks.map((i) => (
            <g key={i}>
              <line
                x1={x(i * model.unit)}
                x2={x(i * model.unit)}
                y1={AXIS_H - 4}
                y2={height - 4}
                stroke="var(--mantine-color-default-border)"
                strokeWidth={i % every === 0 ? 1 : 0.5}
              />
              {i % every === 0 && i < beats ? (
                <text x={x(i * model.unit) + 3} y={AXIS_H - 6}>
                  {i}
                </text>
              ) : null}
            </g>
          ))}
        </g>
        {model.lanes.map((lane, l) => (
          <text
            key={lane.id}
            x={4}
            y={AXIS_H + l * LANE_H + LANE_H / 2 + 4}
            fontSize="12"
            fill="var(--mantine-color-text)"
          >
            {lane.label}
          </text>
        ))}
        {model.events.map((e) => {
          const y = AXIS_H + e.lane * LANE_H + 5
          const on = e.id === selected || e.id === `${selected}~`
          const lit = highlighted?.has(e.id) ?? false
          const dim = highlighted !== undefined && !lit
          const colour = animatorPropColors[e.lane % animatorPropColors.length]
          return (
            <g
              key={e.id}
              onPointerDown={(ev) => {
                ev.stopPropagation()
                onSelect?.(e)
                onSeek(e.at ?? e.start)
              }}
            >
              <rect
                x={x(e.start)}
                y={y}
                width={Math.max(2, x(e.end) - x(e.start))}
                height={LANE_H - 10}
                rx={4}
                fill={colour}
                fillOpacity={on || lit ? 0.55 : dim ? 0.08 : 0.25}
                stroke={lit ? 'var(--mantine-color-text)' : colour}
                strokeOpacity={dim ? 0.4 : 1}
                strokeWidth={on || lit ? 2 : 1}
              >
                <title>
                  {e.label ? `throws ${e.label} at beat ${fmt(e.at)}` : 'holds a prop on'}
                </title>
              </rect>
              {marked?.has(e.id) && e.at !== null ? (
                <circle
                  cx={x(e.at) - 2}
                  cy={y}
                  r={4}
                  fill={`var(--mantine-color-${warningColor}-5)`}
                  stroke="var(--mantine-color-body)"
                >
                  <title>has a review remark</title>
                </circle>
              ) : null}
              {e.label && e.at !== null ? (
                <text
                  x={x(e.at) - 3}
                  y={y + (LANE_H - 10) / 2 + 4}
                  textAnchor="end"
                  fontSize="11"
                  fontWeight={on ? 700 : 500}
                  fill="var(--mantine-color-text)"
                >
                  {e.label}
                </text>
              ) : null}
            </g>
          )
        })}
        {beatNow ? (
          <line
            ref={headRef}
            y1={AXIS_H - 6}
            y2={height - 2}
            stroke="var(--mantine-color-text)"
            strokeWidth={1.5}
            pointerEvents="none"
          />
        ) : null}
      </svg>
      <Text size="xs" c="dimmed">
        A row per hand: a block while it holds a prop, labelled with what it throws at the end.
        Click a block to put the animation at its throw, or click and drag to move it.
      </Text>
    </Box>
  )
}

const fmt = (b: number | null) => (b === null ? '' : String(Math.round(b * 100) / 100))
