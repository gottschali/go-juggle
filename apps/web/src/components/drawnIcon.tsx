import { forwardRef, type ReactNode } from 'react'
import type { Icon, IconProps } from '../icons'

/** Phosphor's stroke width per weight, on its 256-unit grid. */
const strokeWidths = { thin: 8, light: 12, regular: 16, bold: 24, fill: 16, duotone: 16 } as const

/**
 * An icon drawn in Phosphor's style, for what Phosphor has no icon of:
 * strokes on its 256-unit grid, round caps and joins, the stroke width
 * following the weight. Takes the props of a Phosphor icon (`size`, `color`,
 * `weight`, `mirrored`), so it stands in for one wherever an `Icon` is wanted.
 * `draw` returns the shapes; it gets the colour for the few parts drawn filled.
 */
export function drawnIcon(name: string, draw: (color: string) => ReactNode): Icon {
  const icon = forwardRef<SVGSVGElement, IconProps>(function DrawnIcon(
    {
      size = '1em',
      color = 'currentColor',
      weight = 'regular',
      mirrored = false,
      children,
      ...rest
    },
    ref,
  ) {
    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 256 256"
        width={size}
        height={size}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidths[weight]}
        strokeLinecap="round"
        strokeLinejoin="round"
        transform={mirrored ? 'scale(-1, 1)' : undefined}
        {...rest}
      >
        {children}
        {draw(color)}
      </svg>
    )
  })
  icon.displayName = name
  return icon
}
