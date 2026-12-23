import { Box, Text } from '@mantine/core'
import { useEffect, useId, useRef, useState, type ComponentType, type PointerEvent } from 'react'
import { animatorPropColors, warningColor } from '../colors'
import { ArmswapMoveIcon } from '../icons'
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
  onRetime,
  badges,
  onBadge,
  armSwitches,
  onToggleArmSwitch,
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
  /**
   * The selected hold's catch dragged: it is held `dwell` beats (the
   * timeline's) before its throw. Left out, the catch can't be dragged.
   */
  onRetime?: (event: TimelineEvent, dwell: number) => void
  /** The moves on each event (by the model's event ids), drawn as their icons on its hold. */
  badges?: ReadonlyMap<string, TimelineBadge[]>
  /** A move's icon clicked: the host opens that move (its index among the trick's rules). */
  onBadge?: (rule: number) => void
  /**
   * Where the arm on top of crossed arms switches, in the timeline's beats:
   * shown in an Arms row under the hands. Left out, the row isn't shown.
   */
  armSwitches?: readonly number[]
  /** A beat clicked in the Arms row (a throw's, the nearest): add or remove a switch there. */
  onToggleArmSwitch?: (beat: number) => void
}) {
  // the hands' rows with the props' flights in the gap between them
  const laneTop = (l: number) => AXIS_H + l * (LANE_H + GAP)
  const lanesBottom = laneTop(model.lanes.length - 1) + LANE_H
  const clipId = useId()
  const height = lanesBottom + (armSwitches ? ARMS_H : 0) + 6
  // the beats a switch can go on: where a hand throws
  const throwBeats = [
    ...new Set(
      model.events.flatMap((e) => (e.at === null ? [] : [Math.round(e.at * 1000) / 1000])),
    ),
  ].sort((a, b) => a - b)
  const x = (beat: number) => LEFT + (beat / model.length) * (W - LEFT - 8)
  const beatOf = (px: number) => ((px - LEFT) / (W - LEFT - 8)) * model.length
  const svgRef = useRef<SVGSVGElement>(null)
  const headRef = useRef<SVGLineElement>(null)
  const dragging = useRef(false)
  // The selected hold's catch while it is dragged: the dwell it would have.
  const [retime, setRetimeState] = useState<number | null>(null)
  // read by the pointer handlers between renders
  const retimeRef = useRef<number | null>(null)
  const setRetime = (d: number | null) => {
    retimeRef.current = d
    setRetimeState(d)
  }
  const sel = model.events.find((x) => x.id === selected && x.at !== null)
  // a hold across the loop's start has its catch on its piece at the loop's end
  const catchPiece = sel && (model.events.find((x) => x.id === `${sel.id}~`) ?? sel)
  const dwellNow = sel && catchPiece ? mod(sel.at! - catchPiece.start, model.length) : null
  const dwellAt = (e: PointerEvent<SVGElement>) => {
    const svg = svgRef.current
    if (!svg || !sel) return null
    const r = svg.getBoundingClientRect()
    const b = beatOf(((e.clientX - r.left) / r.width) * W)
    const step = model.unit / 20
    const d = Math.round(mod(sel.at! - b, model.length) / step) * step
    return Math.min(Math.max(d, model.unit / 10), model.length - model.unit / 10)
  }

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
        {armSwitches ? (
          <g>
            <text
              x={4}
              y={lanesBottom + ARMS_H / 2 + 4}
              fontSize="12"
              fill="var(--mantine-color-text)"
            >
              Arms
            </text>
            {/* a click in the row adds or removes a switch at the nearest throw */}
            <rect
              x={LEFT}
              y={lanesBottom + 2}
              width={W - LEFT - 8}
              height={ARMS_H - 4}
              fill="transparent"
              style={{ cursor: 'copy' }}
              onPointerDown={(ev) => {
                ev.stopPropagation()
                const svg = svgRef.current
                if (!svg || !throwBeats.length || !onToggleArmSwitch) return
                const r = svg.getBoundingClientRect()
                const b = beatOf(((ev.clientX - r.left) / r.width) * W)
                const near = throwBeats.reduce((a, c) =>
                  Math.abs(c - b) < Math.abs(a - b) ? c : a,
                )
                onToggleArmSwitch(near)
              }}
            >
              <title>
                Click at a throw to switch the arm on top there, or on a switch to remove it
              </title>
            </rect>
            {throwBeats.map((b) => (
              <circle
                key={b}
                cx={x(b)}
                cy={lanesBottom + ARMS_H / 2}
                r={2}
                fill="var(--mantine-color-dimmed)"
                pointerEvents="none"
              />
            ))}
            {armSwitches.map((b) => (
              <g key={b} pointerEvents="none" style={{ color: 'var(--mantine-color-text)' }}>
                <line
                  x1={x(b)}
                  x2={x(b)}
                  y1={AXIS_H}
                  y2={lanesBottom}
                  stroke="var(--mantine-color-text)"
                  strokeOpacity={0.35}
                  strokeDasharray="2 3"
                />
                <svg x={x(b) - 6} y={lanesBottom + ARMS_H / 2 - 6} width={12} height={12}>
                  <ArmswapMoveIcon size={12} />
                </svg>
              </g>
            ))}
          </g>
        ) : null}
        {model.lanes.map((lane, l) => (
          <text
            key={lane.id}
            x={4}
            y={laneTop(l) + LANE_H / 2 + 4}
            fontSize="12"
            fill="var(--mantine-color-text)"
          >
            {lane.label}
          </text>
        ))}
        <g clipPath={`url(#${clipId})`} pointerEvents="none" fill="none">
          {model.flights.flatMap((f, i) => {
            // the edge of a hold that faces the gap: the first row's bottom, the others' top
            const edge = (l: number) => (l === 0 ? laneTop(0) + LANE_H - 5 : laneTop(l) + 5)
            const y0 = edge(f.from)
            const y1 = edge(f.to)
            // a hold split across the loop's start is picked by either piece
            const pick = selected?.replace(/~$/, '')
            const on = f.thrownBy === pick || f.caughtBy === pick
            const lit = highlighted?.has(f.thrownBy) ?? false
            const dim = highlighted !== undefined && !lit
            // a flight landing past the timeline's end comes in again at its start
            const rounds = Math.ceil(f.catchAt / model.length)
            return Array.from({ length: rounds }, (_, k) => {
              const s = -k * model.length
              const x0 = x(f.at + s)
              const x1 = x(f.catchAt + s)
              // back into the same hand: an arc into the gap
              const bulge = (f.from === 0 ? 1 : -1) * GAP * 1.6
              const d =
                f.from === f.to
                  ? `M${x0},${y0} Q${(x0 + x1) / 2},${y0 + bulge} ${x1},${y1}`
                  : `M${x0},${y0} L${x1},${y1}`
              return (
                <path
                  key={`${i}/${k}`}
                  d={d}
                  stroke="var(--mantine-color-text)"
                  strokeOpacity={on || lit ? 0.9 : dim ? 0.12 : 0.35}
                  strokeWidth={on || lit ? 2 : 1}
                />
              )
            })
          })}
        </g>
        {model.events.map((e) => {
          const y = laneTop(e.lane) + 5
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
              {(badges?.get(e.id) ?? []).slice(0, BADGES_SHOWN).map((b, k) => {
                const bx = x(e.start) + 7 + k * 15
                if (bx + 12 > x(e.end) - (e.label ? 22 : 2)) return null
                return (
                  <g
                    key={b.rule}
                    role="button"
                    tabIndex={0}
                    aria-label={`${b.label}: edit the move`}
                    style={{ cursor: 'pointer', color: 'var(--mantine-color-text)' }}
                    onPointerDown={(ev) => {
                      ev.stopPropagation()
                      onBadge?.(b.rule)
                    }}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter' || ev.key === ' ') onBadge?.(b.rule)
                    }}
                  >
                    <title>{`${b.label}: click to edit the move`}</title>
                    <svg x={bx} y={y + (LANE_H - 10 - 12) / 2} width={12} height={12}>
                      <b.Icon size={12} />
                    </svg>
                  </g>
                )
              })}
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
        {onRetime && sel && catchPiece && dwellNow !== null ? (
          // the selected hold's catch, dragged earlier or later
          <g>
            {retime !== null ? (
              <line
                x1={x(mod(sel.at! - retime, model.length))}
                x2={x(mod(sel.at! - retime, model.length))}
                y1={laneTop(sel.lane) + 2}
                y2={laneTop(sel.lane) + LANE_H - 2}
                stroke="var(--mantine-color-text)"
                strokeWidth={2}
                strokeDasharray="3 2"
                pointerEvents="none"
              />
            ) : null}
            <rect
              x={x(catchPiece.start) - 4}
              y={laneTop(sel.lane) + 3}
              width={8}
              height={LANE_H - 6}
              rx={2}
              fill="var(--mantine-color-text)"
              style={{ cursor: 'ew-resize' }}
              role="slider"
              aria-label="Catch of the selected hold"
              aria-valuenow={Math.round((dwellNow / model.unit) * 100) / 100}
              aria-valuetext={`held ${Math.round((dwellNow / model.unit) * 100) / 100} beats`}
              tabIndex={0}
              onKeyDown={(ev) => {
                const by = ev.key === 'ArrowLeft' ? 1 : ev.key === 'ArrowRight' ? -1 : 0
                if (!by) return
                ev.preventDefault()
                onRetime(sel, Math.max(model.unit / 10, dwellNow + (by * model.unit) / 20))
              }}
              onPointerDown={(ev) => {
                ev.stopPropagation()
                setRetime(dwellNow)
                try {
                  ev.currentTarget.setPointerCapture(ev.pointerId)
                } catch {
                  // a pointer the browser no longer tracks: the drag goes on without capture
                }
              }}
              onPointerMove={(ev) => {
                if (retimeRef.current === null) return
                const d = dwellAt(ev)
                if (d !== null) setRetime(d)
              }}
              onPointerUp={() => {
                const d = retimeRef.current
                if (d !== null && Math.abs(d - dwellNow) > 1e-9) onRetime(sel, d)
                setRetime(null)
              }}
            >
              <title>Drag to catch earlier or later</title>
            </rect>
          </g>
        ) : null}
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
        <defs>
          <clipPath id={clipId}>
            <rect x={x(0)} y={0} width={x(model.length) - x(0)} height={height} />
          </clipPath>
        </defs>
      </svg>
      <Text size="xs" c="dimmed">
        A row per hand: a block while it holds a prop, labelled with what it throws at the end.
        Click a block to put the animation at its throw, or click and drag to move it.
      </Text>
    </Box>
  )
}

/** The gap between the hands' rows, where the props' flights cross. */
const GAP = 40

/** The Arms row's height, under the hands' rows. */
const ARMS_H = 22

/** How many of a hold's moves show as icons on it. */
const BADGES_SHOWN = 3

/** A move on an event, as the timeline shows it on the event's hold. */
export interface TimelineBadge {
  /** Its index among the trick's rules. */
  rule: number
  label: string
  Icon: ComponentType<{ size?: number }>
}

const mod = (a: number, n: number) => ((a % n) + n) % n
const fmt = (b: number | null) => (b === null ? '' : String(Math.round(b * 100) / 100))
