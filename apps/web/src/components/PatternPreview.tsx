import { Box, Flex } from '@mantine/core'
import { useIntersection, useReducedMotion } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, type ReactNode } from 'react'
import { orbitColor } from '../lib/orbitColors'
import {
  HAND_HALF_WIDTH,
  previewQueries,
  sampleFrame,
  STILL_SECONDS,
  type PreviewModel,
  type PreviewMotion,
} from '../lib/patternPreview'

// Previews redraw at most this often: small dots move smoothly enough at
// 30 frames a second, and a page of cards does half the work.
const FRAME_MS = 1000 / 30

/** A drawn preview: its model, its SVG elements, and a buffer for one frame. */
interface Running {
  model: PreviewModel
  balls: SVGCircleElement[]
  hands: SVGLineElement[]
  frame: Float64Array
}

function draw({ model, balls, hands, frame }: Running, seconds: number) {
  sampleFrame(model, seconds, frame)
  balls.forEach((el, i) => {
    el.setAttribute('cx', frame[2 * i].toFixed(1))
    el.setAttribute('cy', frame[2 * i + 1].toFixed(1))
  })
  // A hand is a short bar under the ball it holds.
  const w = model.ballR * HAND_HALF_WIDTH
  const below = model.ballR * 1.1
  hands.forEach((el, h) => {
    const x = frame[2 * (balls.length + h)]
    const y = (frame[2 * (balls.length + h) + 1] + below).toFixed(1)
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
    for (const r of running) draw(r, now / 1000)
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
 * A small animation of a siteswap, its balls and hands as dots and bars,
 * for a card. It parses and builds the pattern only once the card scrolls
 * into view, moves only while in view, and stands still for reduced
 * motion. A pattern the animator cannot draw takes no space once that is
 * known.
 */
export function PatternPreview({
  pattern,
  heights,
  motion,
  size = 56,
}: {
  pattern: string
  /** The pattern's throw heights, when known: skips parsing it (and the wasm module). */
  heights?: number[]
  /** How the hands move and how fast, e.g. a trick's own animation; the animator's defaults if left out. */
  motion?: PreviewMotion
  size?: number
}) {
  const { ref, entry } = useIntersection<HTMLDivElement>({ rootMargin: '64px' })
  const visible = entry?.isIntersecting ?? false
  const reducedMotion = useReducedMotion()
  const { data: model } = useQuery({
    ...(heights ? previewQueries.heights(heights) : previewQueries.model(pattern, motion)),
    enabled: visible,
  })
  const svgRef = useRef<SVGSVGElement>(null)

  useEffect(() => {
    const svg = svgRef.current
    if (!model || !svg) return
    const r: Running = {
      model,
      balls: [...svg.querySelectorAll<SVGCircleElement>('circle')],
      hands: [...svg.querySelectorAll<SVGLineElement>('line')],
      frame: new Float64Array(2 * (model.orbits.length + 2)),
    }
    draw(r, reducedMotion ? STILL_SECONDS : performance.now() / 1000)
    if (reducedMotion || !visible) return
    running.add(r)
    schedule()
    return () => {
      running.delete(r)
    }
  }, [model, visible, reducedMotion])

  // Nothing to draw: give the space back rather than hold it empty.
  if (model === null) return null
  const { view, ballR, orbits } = model ?? { view: null, ballR: 0, orbits: [] }
  return (
    <Box ref={ref} w={size} h={size} style={{ flexShrink: 0 }} aria-hidden>
      {view ? (
        <svg
          ref={svgRef}
          width={size}
          height={size}
          viewBox={`${view.x} ${view.y} ${view.size} ${view.size}`}
          display="block"
        >
          {[0, 1].map((hand) => (
            <line
              key={hand}
              stroke="var(--mantine-color-dimmed)"
              strokeWidth={ballR * 0.6}
              strokeLinecap="round"
            />
          ))}
          {orbits.map((orbit, i) => (
            <circle key={i} r={ballR} fill={orbitColor(orbit)} />
          ))}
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
  size = 112,
  children,
}: {
  pattern: string | null
  motion?: PreviewMotion
  size?: number
  children: ReactNode
}) {
  if (!pattern) return children
  return (
    <Flex
      direction={{ base: 'column', sm: 'row-reverse' }}
      align={{ base: 'center', sm: 'flex-start' }}
      gap="sm"
    >
      <PatternPreview pattern={pattern} motion={motion} size={size} />
      <Box w="100%" miw={0} style={{ flex: 1 }}>
        {children}
      </Box>
    </Flex>
  )
}
