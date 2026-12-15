import type { ComponentProps } from 'react'

/**
 * A penguin with its flippers out, for the penguin catch: Phosphor has no
 * penguin. Sized and coloured like Phosphor's icons (`size`, and the current
 * text colour), drawn in the same outline style on a 256 grid.
 */
export function PenguinIcon({
  size = 16,
  ...props
}: { size?: number | string } & Omit<ComponentProps<'svg'>, 'width' | 'height'>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      stroke="currentColor"
      strokeWidth={16}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <ellipse cx="128" cy="140" rx="54" ry="86" />
      <path d="M92 150c0 34 16 60 36 60s36-26 36-60c0-26-16-44-36-44s-36 18-36 44Z" />
      <path d="M78 118 24 170M178 118l54 52" />
      <path d="m116 74 12 14 12-14" />
      <circle cx="108" cy="58" r="5" fill="currentColor" stroke="none" />
      <circle cx="148" cy="58" r="5" fill="currentColor" stroke="none" />
    </svg>
  )
}
