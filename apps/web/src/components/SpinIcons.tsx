// The props' named spins, drawn by hand in Phosphor's style: the prop from
// the view that shows its spin best, and one arrow round it (a circle for a
// flip or a wheel, a flat ellipse for a turn about the upright, straight up
// for a flat). The arrow turns the other way for a reverse spin. Import them
// through `spinIcon` in src/icons.ts (spinIcon.ts).

import type { ReactNode } from 'react'

type P = [number, number]

const f = (n: number) => Math.round(n * 10) / 10
const pt = ([x, y]: P) => `${f(x)} ${f(y)}`
const rad = (deg: number) => (deg * Math.PI) / 180

/** An arrowhead at `tip`, pointing along `dir`. */
function head(tip: P, dir: P) {
  const l = Math.hypot(...dir)
  const [x, y] = [dir[0] / l, dir[1] / l]
  const back = (s: number): P => {
    const a = rad(40) * s
    return [
      tip[0] - 40 * (x * Math.cos(a) - y * Math.sin(a)),
      tip[1] - 40 * (y * Math.cos(a) + x * Math.sin(a)),
    ]
  }
  return <path d={`M${pt(back(1))} L${pt(tip)} L${pt(back(-1))}`} />
}

/**
 * An arc of an ellipse about (cx, cy) from one angle to another (degrees, 0
 * to the right, 90 down), its head on the `to` end, or on the `from` end
 * when the spin is reversed.
 */
function turn(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  from: number,
  to: number,
  rev: boolean,
) {
  const [a, b] = rev ? [to, from] : [from, to]
  const p = (d: number): P => [cx + rx * Math.cos(rad(d)), cy + ry * Math.sin(rad(d))]
  const s = Math.sign(b - a)
  const end = p(b)
  const tangent: P = [-rx * Math.sin(rad(b)) * s, ry * Math.cos(rad(b)) * s]
  const large = Math.abs(b - a) > 180 ? 1 : 0
  return (
    <>
      <path d={`M${pt(p(a))} A${rx} ${ry} 0 ${large} ${b > a ? 1 : 0} ${pt(end)}`} />
      {head(end, tangent)}
    </>
  )
}

/**
 * A circle round (cx, cy), open at the top like Phosphor's rotate arrows:
 * counterclockwise, or clockwise when `cw`.
 */
const circle = (cx: number, cy: number, r: number, cw: boolean) => turn(cx, cy, r, r, 240, -60, cw)

/** Straight up, beside the prop: a flat, which does not turn. */
const rise = (x: number) => (
  <>
    <path d={`M${x} 216 V48`} />
    {head([x, 44], [0, -1])}
  </>
)

// ClubPropIcon's club, its top up: the outline, the handle and the knob.
const CLUB_BODY =
  'M-18 -115.2 H18 L27 -86.4 C34.2 -72 34.2 -45 25.2 -27 L1.8 27 H-1.8 L-25.2 -27 C-34.2 -45 -34.2 -72 -27 -86.4 Z'

/** A club about (x, y), turned `angle` degrees clockwise from top up, `scale` its size. */
function club(x: number, y: number, angle: number, scale: number, color: string) {
  return (
    <g
      transform={`translate(${x} ${y}) rotate(${angle}) scale(${scale}) translate(0 -4.5)`}
      strokeWidth={f(16 / scale)}
    >
      <path d={CLUB_BODY} />
      <path d="M0 27 V104.4" />
      <rect x="-18" y="108" width="36" height="16" rx="6" fill={color} />
    </g>
  )
}

/** A ring face on. */
const faceRing = (x: number, y: number, r: number) => (
  <>
    <circle cx={x} cy={y} r={r} />
    <circle cx={x} cy={y} r={f(r * 0.6)} />
  </>
)

/** A ring lying flat, seen a little from above. */
const flatRing = (x: number, y: number, rx: number) => (
  <>
    <ellipse cx={x} cy={y} rx={rx} ry={f(rx * 0.36)} />
    <ellipse cx={x} cy={y} rx={f(rx * 0.58)} ry={f(rx * 0.16)} />
  </>
)

/** A ring on its edge, its face to the side. */
const edgeRing = (x: number, y: number, ry: number) => (
  <ellipse cx={x} cy={y} rx={f(ry * 0.28)} ry={ry} />
)

/** A teapot: the pot, its lid, the spout and the handle. */
const teapot = (
  <>
    <ellipse cx="128" cy="142" rx="44" ry="34" />
    <circle cx="128" cy="98" r="8" />
    <path d="M170 132 L196 108" />
    <path d="M88 124 C64 124 64 160 90 158" />
  </>
)

/**
 * A helicopter's rotor from above, for a spin about the upright: four long
 * blades in a pinwheel and two arrows in the gaps, turning counterclockwise
 * (seen from above, the spin's own way), or clockwise when reversed.
 */
const rotor = (rev: boolean) => (
  <>
    {[20, 110, 200, 290].map((deg) => {
      const [x, y] = [f(128 + 58 * Math.cos(rad(deg))), f(128 + 58 * Math.sin(rad(deg)))]
      return (
        <ellipse key={deg} cx={x} cy={y} rx="56" ry="17" transform={`rotate(${deg} ${x} ${y})`} />
      )
    })}
    {turn(128, 128, 112, 112, -92, -138, rev)}
    {turn(128, 128, 112, 112, 88, 42, rev)}
  </>
)

/**
 * A frying pan, its pancake the ring lying flat, and the flip rising out of
 * it back over toward the handle; for a reverse spin it flips away from it.
 */
const pan = (rev: boolean) => (
  <>
    {flatRing(150, 170, 74)}
    <g transform="translate(66 132) rotate(39)">
      <rect x="-36" y="-13" width="64" height="26" rx="10" />
    </g>
    {rev ? (
      <>
        <path d="M176 150 C176 106 196 76 232 64" />
        {head([232, 64], [36, -12])}
      </>
    ) : (
      <>
        <path d="M196 150 C214 110 196 72 150 52" />
        {head([150, 52], [-46, -20])}
      </>
    )}
  </>
)

type Drawing = (color: string, rev: boolean) => ReactNode

/**
 * The drawings, by prop type and the name it gives the spin
 * (animator-three's PROPS[type].spins). A turn drawn counterclockwise is
 * the spin's own way: a side view has the juggler on the left, so a normal
 * club spin's top turns back over toward them. Throws that do not turn are
 * seen from the front, rising.
 */
const DRAWINGS: Record<string, Drawing> = {
  'club.normal': (c, rev) => (
    <>
      {club(128, 132, 45, 0.58, c)}
      {circle(128, 132, 100, rev)}
    </>
  ),
  'club.overhead': (c, rev) => (
    <>
      {club(128, 132, -45, 0.58, c)}
      {circle(128, 132, 100, !rev)}
    </>
  ),
  'club.flat': (c) => (
    <>
      {club(100, 130, 20, 0.66, c)}
      {rise(204)}
    </>
  ),
  'club.helicopter': (_, rev) => rotor(rev),
  'club.flatFront': (c, rev) => (
    <>
      {club(128, 132, 90, 0.58, c)}
      {circle(128, 132, 100, rev)}
    </>
  ),
  'club.dip': (c, rev) => (
    <>
      {club(128, 132, -90, 0.58, c)}
      {circle(128, 132, 100, !rev)}
    </>
  ),
  // a ring thrown with its face to the side turns only in its own plane,
  // which does not show: seen from the front, on its edge and rising
  'ring.basic': () => (
    <>
      {edgeRing(104, 132, 76)}
      {rise(200)}
    </>
  ),
  'ring.pancake': (_, rev) => pan(rev),
  // the pan the other way round: the flip goes out to the side
  'ring.outsidePancake': (_, rev) => <g transform="translate(256 0) scale(-1 1)">{pan(rev)}</g>,
  'ring.helicopter': (_, rev) => rotor(rev),
  'ring.flat': () => (
    <>
      {flatRing(100, 150, 72)}
      {rise(208)}
    </>
  ),
  'ring.flatFront': () => (
    <>
      {faceRing(98, 132, 62)}
      {rise(208)}
    </>
  ),
  'teapot.tumble': (_, rev) => (
    <>
      {teapot}
      {circle(128, 132, 100, rev)}
    </>
  ),
}

/** A spin of no name: an axis seen end on and a turn round it. */
const CUSTOM: Drawing = (c, rev) => (
  <>
    <circle cx="128" cy="132" r="18" fill={c} />
    {circle(128, 132, 96, rev)}
  </>
)

/** The drawing of a prop type's named spin, or of one with no name. */
export function SpinDrawing({
  spin,
  reverse,
  color,
}: {
  /** The prop type and the spin's name, `club.helicopter`; null for a spin of no name. */
  spin: string | null
  reverse: boolean
  color: string
}) {
  const draw = (spin !== null && DRAWINGS[spin]) || CUSTOM
  return <>{draw(color, reverse)}</>
}
