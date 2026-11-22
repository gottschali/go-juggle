import { forwardRef } from 'react'
import type { Icon, IconProps } from '../icons'

/** Phosphor's stroke width per weight, on its 256-unit grid. */
const strokeWidths = { thin: 8, light: 12, regular: 16, bold: 24, fill: 16, duotone: 16 } as const

/**
 * A Swiss army knife, in Phosphor's drawing style, for what Phosphor has no
 * icon of: the siteswap tools, "the Swiss army knife for siteswaps". Takes the
 * props of a Phosphor icon (`size`, `color`, `weight`, `mirrored`), so it
 * stands in for one wherever an `Icon` is wanted (`SiteswapToolsIcon`).
 */
export const PocketKnifeIcon: Icon = forwardRef<SVGSVGElement, IconProps>(function PocketKnifeIcon(
  { size = '1em', color = 'currentColor', weight = 'regular', mirrored = false, children, ...rest },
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
      {/* The handle, with the pivot the tools fold out of. */}
      <rect x="32" y="136" width="192" height="72" rx="28" />
      <circle cx="68" cy="172" r="4" fill={color} />
      {/* The blade, open. */}
      <path d="M72 136 V56 C72 44 84 40 92 50 C128 90 148 112 160 136" />
      {/* A screwdriver, open. */}
      <path d="M196 136 V76 M178 76 H214" />
    </svg>
  )
})
