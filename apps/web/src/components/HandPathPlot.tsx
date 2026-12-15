import {
  drawPaths,
  handPaths,
  PATH_VIEWS,
  projectPoint,
  sampleTrack,
  STILL_CM_S,
  type PathView,
  type Sim,
} from '@gojuggle/animator-core'
import { Group, SegmentedControl, Stack, Text } from '@mantine/core'
import { useEffect, useMemo, useState } from 'react'
import { handPathColors } from '../colors'

const VIEW_LABELS: Record<PathView, string> = { front: 'Front', top: 'Above', side: 'Side' }

/**
 * The juggler's hands' paths over one period of their movement, flat in one
 * view: solid while a hand holds a prop, dashed empty, a dot wherever it
 * stands still, and where each hand is now when `beatNow` is given. What the
 * 3D animation hides in motion shows here at a glance: a frozen hold, a
 * corner, a jump, a dwell that does not dip. For the animation itself, use
 * PatternAnimator; this only reads the sim it built (its `onSim`).
 */
export function HandPathPlot({
  sim,
  tempo,
  view: viewProp,
  beatNow,
  height = 220,
}: {
  sim: Sim
  /** Beats per second, as the sim was built for. */
  tempo: number
  /** Which way to look; the plot offers to change it when not given. */
  view?: PathView
  /** Where the animation is, in beats from its loop's start, read each frame; none for no marks. */
  beatNow?: () => number | null
  height?: number
}) {
  const [ownView, setView] = useState<PathView>('front')
  const view = viewProp ?? ownView
  const beatDur = 1 / (tempo * (sim.unit ?? 1))
  const paths = useMemo(() => handPaths(sim, beatDur), [sim, beatDur])
  const drawing = useMemo(() => drawPaths(paths, view), [paths, view])
  const [now, setNow] = useState<[number, number][] | null>(null)
  useEffect(() => {
    if (!beatNow) return
    let raf = 0
    const tick = () => {
      const b = beatNow()
      setNow(
        b === null
          ? null
          : [0, 1].map((h) =>
              projectPoint(
                sampleTrack(sim.handSegs[h], sim.loop.start + (b % sim.loop.len), beatDur),
                view,
              ),
            ),
      )
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [beatNow, sim, beatDur, view])

  const { x0, y0, x1, y1 } = drawing.box
  const w = x1 - x0
  const h = y1 - y0
  // the paths in cm, y up: flip it for SVG
  const pt = ([x, y]: [number, number]) => `${(x - x0).toFixed(1)},${(y1 - y).toFixed(1)}`
  const stillShare = (hand: number) =>
    Math.round((100 * drawing.hands[hand].still.length) / Math.max(1, paths.hands[hand].length))

  return (
    <Stack gap={4}>
      <svg
        role="img"
        aria-label={`The hands' paths seen from the ${view}`}
        viewBox={`0 0 ${w.toFixed(1)} ${h.toFixed(1)}`}
        height={height}
        style={{ width: '100%' }}
      >
        {drawing.hands.map((hand, i) => (
          <g key={i} stroke={handPathColors.hands[i]} fill="none" strokeWidth={2}>
            {hand.runs.map((run, j) => (
              <polyline
                key={j}
                points={run.pts.map(pt).join(' ')}
                strokeDasharray={run.holding ? undefined : '4 3'}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {hand.still.map((p, j) => {
              const [cx, cy] = pt(p).split(',')
              return (
                <circle
                  key={j}
                  cx={cx}
                  cy={cy}
                  r={0.9}
                  fill={handPathColors.still}
                  stroke="none"
                  opacity={0.6}
                />
              )
            })}
          </g>
        ))}
        {now?.map((p, i) => {
          const [cx, cy] = pt(p).split(',')
          return (
            <circle
              key={i}
              cx={cx}
              cy={cy}
              r={2}
              fill={handPathColors.hands[i]}
              stroke={handPathColors.now}
              strokeWidth={0.5}
            />
          )
        })}
      </svg>
      <Group gap="xs" justify="space-between" wrap="nowrap">
        <Text size="xs" c="dimmed">
          Right blue, left orange; solid holding, dashed empty. Still (under {STILL_CM_S} cm/s):
          right {stillShare(0)}%, left {stillShare(1)}%.
        </Text>
        {viewProp ? null : (
          <SegmentedControl
            size="xs"
            aria-label="View the hand paths from"
            value={view}
            onChange={(v) => setView(v as PathView)}
            data={PATH_VIEWS.map((v) => ({ value: v, label: VIEW_LABELS[v] }))}
          />
        )}
      </Group>
    </Stack>
  )
}
