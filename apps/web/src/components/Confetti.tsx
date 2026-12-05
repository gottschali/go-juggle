import { useReducedMotion } from '@mantine/hooks'
import { useEffect, useRef } from 'react'
import { orbitFallbackColor, orbitPalette } from '../colors'

interface Piece {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  spin: number
  angle: number
  color: string
}

const PIECES = 140
const SECONDS = 3

/**
 * A burst of confetti over the whole screen, for a level cleared. It starts
 * again whenever `burst` changes, ignores the pointer and draws nothing for
 * people who prefer less motion.
 */
export function Confetti({ burst, originY = 0.35 }: { burst: number; originY?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    const el = canvas.current
    if (!el || burst === 0 || reducedMotion) return
    const ctx = el.getContext('2d')
    if (!ctx) return
    el.width = window.innerWidth
    el.height = window.innerHeight
    const pieces: Piece[] = Array.from({ length: PIECES }, (_, i) => ({
      x: el.width / 2 + (Math.random() - 0.5) * 120,
      y: el.height * originY,
      vx: (Math.random() - 0.5) * 16,
      vy: -Math.random() * 14 - 4,
      size: 6 + Math.random() * 6,
      spin: (Math.random() - 0.5) * 0.4,
      angle: Math.random() * Math.PI,
      color: orbitPalette[i % orbitPalette.length],
    }))
    const started = performance.now()
    let frame = 0
    const draw = (now: number) => {
      const elapsed = (now - started) / 1000
      ctx.clearRect(0, 0, el.width, el.height)
      ctx.globalAlpha = Math.max(0, Math.min(1, SECONDS - elapsed))
      for (const p of pieces) {
        p.vy += 0.35
        p.vx *= 0.99
        p.x += p.vx
        p.y += p.vy
        p.angle += p.spin
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.angle)
        ctx.fillStyle = resolveColor(el, p.color)
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
        ctx.restore()
      }
      if (elapsed < SECONDS) frame = requestAnimationFrame(draw)
      else ctx.clearRect(0, 0, el.width, el.height)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [burst, originY, reducedMotion])

  return (
    <canvas
      ref={canvas}
      aria-hidden
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 500,
      }}
    />
  )
}

/** A canvas cannot read `var(--x)`, so a palette entry is resolved to the color the theme gives it. */
function resolveColor(el: HTMLElement, color: string): string {
  const name = color.match(/^var\((.+?)(?:,.*)?\)$/)?.[1]
  if (!name) return color
  return getComputedStyle(el).getPropertyValue(name).trim() || orbitFallbackColor
}
