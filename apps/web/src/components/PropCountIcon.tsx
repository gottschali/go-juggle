import { ManyPropsIcon } from '../icons'

/** Ball centres and radius on a 24-unit square, for one to nine props. */
const layouts: { r: number; at: [number, number][] }[] = [
  { r: 6, at: [[12, 12]] },
  {
    r: 4.5,
    at: [
      [6.5, 12],
      [17.5, 12],
    ],
  },
  {
    r: 4.5,
    at: [
      [12, 6.5],
      [6.5, 16.5],
      [17.5, 16.5],
    ],
  },
  {
    r: 4,
    at: [
      [7, 7],
      [17, 7],
      [7, 17],
      [17, 17],
    ],
  },
  // From five on, a die's faces on a 3x3 grid.
  ...[
    [0, 2, 4, 6, 8],
    [0, 2, 3, 5, 6, 8],
    [0, 2, 3, 4, 5, 6, 8],
    [0, 1, 2, 3, 5, 6, 7, 8],
    [0, 1, 2, 3, 4, 5, 6, 7, 8],
  ].map((cells) => ({
    r: 2.8,
    at: cells.map((c) => [4.5 + (c % 3) * 7.5, 4.5 + Math.floor(c / 3) * 7.5] as [number, number]),
  })),
]

/**
 * A trick's prop count as a picture: that many balls, one to nine, and an
 * asterisk ("many") from ten on. Beside the number it stands for, where
 * a fixed three-ball icon read as "three props" on every trick.
 */
export function PropCountIcon({ count, size = 16 }: { count: number; size?: number }) {
  const layout = layouts[count - 1]
  if (!layout) return <ManyPropsIcon size={size} weight="bold" aria-hidden />
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      {layout.at.map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r={layout.r} />
      ))}
    </svg>
  )
}
