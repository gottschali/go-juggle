/** How far in from the edges an endless diagram fades out, in pixels. */
const FADE = 36

/**
 * The mask an endless diagram draws through, fading out at its left and
 * right edges so the pattern seems to go on: put it in the SVG and give the
 * drawing `mask={`url(#${id})`}`.
 */
export function EdgeFade({ id, width, height }: { id: string; width: number; height: number }) {
  return (
    <defs>
      <linearGradient id={`${id}-fade`} gradientUnits="userSpaceOnUse" x1="0" x2={width}>
        <stop offset="0" stopColor="black" />
        <stop offset={FADE / width} stopColor="white" />
        <stop offset={1 - FADE / width} stopColor="white" />
        <stop offset="1" stopColor="black" />
      </linearGradient>
      <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
        <rect x="0" y="0" width={width} height={height} fill={`url(#${id}-fade)`} />
      </mask>
    </defs>
  )
}
