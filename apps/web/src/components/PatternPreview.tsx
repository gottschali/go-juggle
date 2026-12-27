import { allThrownBy, atRest, qRotate, type Quat, type Vec3 } from '@gojuggle/animator-core'
import type { PropType, Spin } from '@gojuggle/animator-three'
import { Box, Flex } from '@mantine/core'
import { useIntersection } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useMotionGate } from '../hooks/useMotionGate'
import { orbitColor } from '../lib/orbitColors'
import {
  FIGURE,
  previewQueries,
  sampleFrame,
  sampleTurns,
  startAt,
  STILL_SECONDS,
  type TurningProp,
} from '../lib/patternPreview'
import { HAND_HALF_WIDTH, type PreviewModel, type PreviewMotion } from '../lib/previewModel'

// Previews play at this share of the pattern's tempo, as slow as the 3D
// animator's default speed or slower, so the eye can follow a ball.
const SPEED = 0.3

// Previews redraw at most this often: small dots move smoothly enough at
// 30 frames a second, and a page of cards does half the work.
const FRAME_MS = 1000 / 30

/** What a preview draws its props as: a ball (and a teapot) as a dot. */
type PreviewProp = 'ball' | TurningProp
const previewProp = (prop: PropType | undefined): PreviewProp =>
  prop === 'club' || prop === 'ring' ? prop : 'ball'

// Clubs and rings are seen a little from above, so the depth of a club
// turning end over end, or of a ring standing face to the side, shows: a
// centimetre forward is this far right and down in the view.
const DEPTH = [0.35, 0.3] as const
/** A direction in the scene (right, forward, up) as the view shows it (right, down). */
const seen = ([right, forward, up]: Vec3): [number, number] => [
  right + DEPTH[0] * forward,
  DEPTH[1] * forward - up,
]
// A club (in ball radii) and its outline, along its length (x, the knob at
// -0.45 and the top at 0.55 of it, centred where it balances) and across
// (y, the body's half width at 1).
const CLUB_LENGTH = 6
const CLUB_WIDTH = 0.7
const CLUB_OUTLINE =
  'M-0.45 -0.35 L-0.4 -0.18 L-0.1 -0.2 Q0.1 -0.5 0.3 -1 Q0.55 -0.8 0.55 0 Q0.55 0.8 0.3 1 Q0.1 0.5 -0.1 0.2 L-0.4 0.18 L-0.45 0.35 Z'
// A ring's radius and band (in ball radii), and how flat it gets seen from its edge.
const RING_RADIUS = 2.2
const RING_BAND = 0.45
const RING_EDGE = 0.02
// The room clubs and rings need beyond a ball's at the edges of the view, in ball radii.
const PROP_ROOM = 2.5

/**
 * A ring turned by `q` as the view sees it: the ellipse its circle's two axes
 * span, as its half widths (in the ring's radius) and its angle (degrees).
 */
function ringEllipse(q: Quat): { rx: number; ry: number; angle: number } {
  const [a, c] = seen(qRotate(q, [1, 0, 0]))
  const [b, d] = seen(qRotate(q, [0, 1, 0]))
  const wide = Math.hypot(a + d, c - b) / 2
  const flat = Math.hypot(a - d, c + b) / 2
  const angle = (Math.atan2(c + b, a - d) + Math.atan2(c - b, a + d)) / 2
  return { rx: wide + flat, ry: Math.abs(wide - flat), angle: (angle * 180) / Math.PI }
}

// The stick figure's line width on screen, whatever the pattern's scale.
const FIGURE_STROKE_PX = 2.5

// How far an elbow follows its hand across, the upper arm swinging with it.
const ELBOW_FOLLOWS = 0.4

/**
 * Where an arm's elbow goes, from its shoulder toward its hand (view
 * points): seen from the front, the upper arm hangs down by the body, its
 * length below the shoulder, swung a little toward the hand, and the
 * forearm reaches forward (foreshortened) to the hand.
 */
function elbow(sx: number, sy: number, hx: number, hy: number): [number, number] {
  const ex = sx + ELBOW_FOLLOWS * (hx - sx)
  const down = Math.sqrt(Math.max(0, FIGURE.upperArm ** 2 - (ex - sx) ** 2))
  return [ex, Math.min(sy + down, Math.max(sy, hy))]
}

// How many beats after its last first throw a start alone stands still.
const START_ONLY_BEATS = 8

/** A drawn preview: its model, its SVG elements, and buffers for one frame. */
interface Running {
  model: PreviewModel
  prop: PreviewProp
  props: SVGElement[]
  hands: SVGLineElement[]
  /** The stick figure's arms, shoulder to elbow to hand, if it has one. */
  arms: SVGPolylineElement[]
  frame: Float64Array
  /** When it began (ms), if it plays from the balls in the hands. */
  startedAt?: number
  /** Stand still once the start has been seen: the motion was asked for, but no loop. */
  startOnly?: boolean
  /** Called once every ball of the start has been thrown. */
  onStarted?: () => void
  /** How the clubs or rings turn, null for the default. */
  spin: Spin | null
  /** The "Go!" shown as a start begins. */
  go: SVGTextElement | null
}

/** Draws a preview at the page's time `now` (ms), or its still. */
function draw(running: Running, now: number | 'still') {
  const { model, prop, props, hands, arms, frame, spin, startedAt } = running
  const seconds = now === 'still' ? STILL_SECONDS : (SPEED * now) / 1000
  // a frame's time can be a little before the press that started it
  const start =
    startedAt !== undefined && now !== 'still'
      ? startAt(model, Math.max(0, now - startedAt) / 1000, SPEED)
      : undefined
  if (start) {
    const thrown = allThrownBy(model.waiting)
    if (start.beat >= thrown) {
      running.onStarted?.()
      running.onStarted = undefined
    }
    if (running.startOnly) start.beat = Math.min(start.beat, thrown + START_ONLY_BEATS)
  }
  running.go?.setAttribute('visibility', start && atRest(start) ? 'visible' : 'hidden')
  sampleFrame(model, seconds, frame, start)
  const turns = prop === 'ball' ? [] : sampleTurns(model, prop, seconds, start, spin)
  props.forEach((el, i) => {
    const [x, y] = [frame[2 * i].toFixed(1), frame[2 * i + 1].toFixed(1)]
    if (prop === 'ball') {
      el.setAttribute('cx', x)
      el.setAttribute('cy', y)
    } else if (prop === 'ring') {
      const { rx, ry, angle } = ringEllipse(turns[i])
      const r = RING_RADIUS * model.ballR
      el.setAttribute('rx', (rx * r).toFixed(2))
      el.setAttribute('ry', (Math.max(RING_EDGE, ry) * r).toFixed(2))
      el.setAttribute('transform', `translate(${x} ${y}) rotate(${angle.toFixed(1)})`)
    } else {
      // The club's length the way it points, its width across that as the
      // view shows it.
      const [ax, ay] = seen(qRotate(turns[i], [0, 0, 1]))
      const k = Math.hypot(ax, ay)
      const [l, w] = [CLUB_LENGTH * model.ballR, CLUB_WIDTH * model.ballR]
      const m = [ax * l, ay * l, (-ay / k) * w, (ax / k) * w].map((v) => v.toFixed(2))
      el.setAttribute('transform', `matrix(${m.join(' ')} ${x} ${y})`)
    }
  })
  // A hand is a short bar under the ball it holds, or where an arm ends.
  const w = model.ballR * HAND_HALF_WIDTH
  const below = model.ballR * 1.1
  arms.forEach((el, h) => {
    const [sx, sy] = FIGURE.shoulders[h]
    const [hx, hy] = [frame[2 * (props.length + h)], frame[2 * (props.length + h) + 1] + below]
    const [ex, ey] = elbow(sx, sy, hx, hy)
    el.setAttribute('points', [sx, sy, ex, ey, hx, hy].map((v) => v.toFixed(1)).join(' '))
  })
  hands.forEach((el, h) => {
    const x = frame[2 * (props.length + h)]
    const y = (frame[2 * (props.length + h) + 1] + below).toFixed(1)
    el.setAttribute('x1', (x - w).toFixed(1))
    el.setAttribute('x2', (x + w).toFixed(1))
    el.setAttribute('y1', y)
    el.setAttribute('y2', y)
  })
}

// One animation loop for every preview on the page: each visible preview
// joins `running`, and the loop runs while any has and the tab is shown.
const running = new Set<Running>()
let rafId = 0
let lastDrawn = 0

function tick(now: number) {
  rafId = 0
  if (now - lastDrawn >= FRAME_MS) {
    lastDrawn = now
    for (const r of running) draw(r, now)
  }
  schedule()
}

function schedule() {
  if (rafId || running.size === 0 || document.hidden) return
  rafId = requestAnimationFrame(tick)
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(rafId)
      rafId = 0
    } else schedule()
  })
}

/**
 * A small animation of a siteswap, its balls and hands as dots and bars
 * (or its clubs and rings, simply drawn), for a card. It parses and builds the pattern only once the card scrolls
 * into view, moves only while in view, and with reduced motion stands still
 * until the pointer rests on it. With `start` it begins with the balls in the
 * hands, once for each new value, and goes on into the pattern. A pattern the animator cannot draw takes no space once that is
 * known.
 */
export function PatternPreview({
  pattern,
  heights,
  motion,
  size = 56,
  prop: propType,
  figure = false,
  start,
  entry: withEntry = false,
  onStarted,
  orbitOrder,
}: {
  pattern: string
  /** The pattern's throw heights, when known: skips parsing it (and the wasm module). */
  heights?: number[]
  /** How the hands move and how fast, e.g. a trick's own animation; the animator's defaults if left out. */
  motion?: PreviewMotion
  size?: number
  /** What is juggled: balls if left out; clubs and rings turn as `motion` says, or as thrown by default. */
  prop?: PropType
  /** Draw a stick figure juggling them, its arms reaching to the hands. */
  figure?: boolean
  /** Plays from the balls in the hands instead of joining the loop; another number plays it again. */
  start?: number
  /** Whether that start makes the throws into an excited pattern first. */
  entry?: boolean
  /** Called when a start is over: every ball thrown, or no preview to play it in. */
  onStarted?: () => void
  /** For a rotation of a pattern drawn beside it: the orbit there of each orbit here, to color them alike (orbitsOfRotation). */
  orbitOrder?: number[]
}) {
  const { t } = useTranslation()
  const prop = previewProp(propType)
  const { ref, entry } = useIntersection<HTMLDivElement>({ rootMargin: '64px' })
  const visible = entry?.isIntersecting ?? false
  const { reduced, playing: allowed, hoverProps } = useMotionGate()
  // Pressing play asks for the start, reduced motion or not.
  const playing = allowed || start !== undefined
  const { data: model } = useQuery({
    ...(heights
      ? previewQueries.heights(heights, figure)
      : previewQueries.model(pattern, motion, figure, withEntry)),
    enabled: visible,
  })
  const svgRef = useRef<SVGSVGElement>(null)
  const onStartedRef = useRef(onStarted)
  useEffect(() => {
    onStartedRef.current = onStarted
  })
  // When each start began to show: scrolling it away and back does not restart it.
  const started = useRef<{ start: number; at: number } | null>(null)

  useEffect(() => {
    if (model === null && start !== undefined) onStartedRef.current?.()
    const svg = svgRef.current
    if (!model || !svg) return
    if (start !== undefined && started.current?.start !== start)
      started.current = { start, at: performance.now() }
    const r: Running = {
      model,
      prop,
      props: [...svg.querySelectorAll<SVGElement>('[data-prop]')],
      hands: [...svg.querySelectorAll<SVGLineElement>('line[data-hand]')],
      arms: [...svg.querySelectorAll<SVGPolylineElement>('polyline[data-arm]')],
      frame: new Float64Array(2 * (model.orbits.length + 2)),
      spin: motion?.spin ?? null,
      go: svg.querySelector('[data-go]'),
      ...(start !== undefined && {
        startedAt: started.current!.at,
        startOnly: reduced,
        onStarted: () => onStartedRef.current?.(),
      }),
    }
    draw(r, playing ? performance.now() : 'still')
    if (!playing || !visible) return
    running.add(r)
    schedule()
    return () => {
      running.delete(r)
    }
  }, [model, prop, figure, visible, playing, reduced, start, motion?.spin])

  // Nothing to draw: give the space back rather than hold it empty.
  if (model === null) return null
  const { view, ballR, orbits: own } = model ?? { view: null, ballR: 0, orbits: [] }
  const orbits = own.map((orbit) => orbitOrder?.[orbit] ?? orbit)
  // The view grown by the room clubs and rings take, and up to the figure's head.
  const room = prop === 'ball' ? 0 : PROP_ROOM * ballR
  const box = view && {
    x: view.x - room,
    y: view.y - room,
    size: view.size + 2 * room,
  }
  if (box && figure) {
    const top = FIGURE.head.y - FIGURE.head.r - ballR
    const grow = Math.max(0, box.y - top)
    Object.assign(box, { x: box.x - grow / 2, y: box.y - grow, size: box.size + grow })
  }
  const line = { stroke: 'var(--mantine-color-dimmed)', strokeLinecap: 'round' } as const
  return (
    <Box ref={ref} w={size} h={size} style={{ flexShrink: 0 }} aria-hidden {...hoverProps}>
      {view ? (
        <svg
          ref={svgRef}
          width={size}
          height={size}
          viewBox={`${box!.x} ${box!.y} ${box!.size} ${box!.size}`}
          display="block"
          // a hand holding several balls at a start can be wider than the pattern
          overflow="visible"
        >
          {figure ? (
            <g
              fill="none"
              strokeWidth={(FIGURE_STROKE_PX * box!.size) / size}
              strokeLinejoin="round"
              {...line}
            >
              <circle cx={FIGURE.head.x} cy={FIGURE.head.y} r={FIGURE.head.r} />
              <polyline
                points={[...FIGURE.shoulders[0], ...FIGURE.neck, ...FIGURE.shoulders[1]].join(' ')}
              />
              <line x1={FIGURE.neck[0]} y1={FIGURE.neck[1]} x2={0} y2={box!.y + box!.size} />
              {[0, 1].map((hand) => (
                <polyline key={hand} data-arm />
              ))}
            </g>
          ) : null}
          {/* the figure's arms show its hands; without it, a bar under each */}
          {figure
            ? null
            : [0, 1].map((hand) => (
                <line key={hand} data-hand strokeWidth={ballR * 0.6} {...line} />
              ))}
          {orbits.map((orbit, i) =>
            prop === 'ball' ? (
              <circle key={i} data-prop r={ballR} fill={orbitColor(orbit)} />
            ) : prop === 'ring' ? (
              <ellipse
                key={i}
                data-prop
                fill="none"
                stroke={orbitColor(orbit)}
                strokeWidth={RING_BAND * ballR}
              />
            ) : (
              <path key={i} data-prop d={CLUB_OUTLINE} fill={orbitColor(orbit)} />
            ),
          )}
          <text
            data-go
            visibility="hidden"
            x={box!.x + box!.size / 2}
            y={box!.y + box!.size * 0.45}
            fontSize={box!.size * 0.4}
            fontWeight={700}
            textAnchor="middle"
            fill="currentColor"
          >
            {t('animator.go')}
          </text>
        </svg>
      ) : null}
    </Box>
  )
}

/**
 * Content with a pattern's preview beside it: on its right where there is
 * room, above it, centred, on a phone, where a column beside it would
 * squeeze the content.
 */
export function WithPatternPreview({
  pattern,
  motion,
  prop,
  figure,
  size = 112,
  start,
  entry,
  onStarted,
  orbitOrder,
  children,
}: {
  pattern: string | null
  motion?: PreviewMotion
  prop?: PropType
  figure?: boolean
  size?: number
  /** See PatternPreview. */
  start?: number
  entry?: boolean
  onStarted?: () => void
  orbitOrder?: number[]
  children: ReactNode
}) {
  if (!pattern) return children
  return (
    <Flex
      direction={{ base: 'column', sm: 'row-reverse' }}
      align={{ base: 'center', sm: 'flex-start' }}
      gap="sm"
    >
      <PatternPreview
        pattern={pattern}
        motion={motion}
        prop={prop}
        figure={figure}
        size={size}
        start={start}
        entry={entry}
        onStarted={onStarted}
        orbitOrder={orbitOrder}
      />
      <Box w="100%" miw={0} style={{ flex: 1 }}>
        {children}
      </Box>
    </Flex>
  )
}
