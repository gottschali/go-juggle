// The juggling props, drawn in Phosphor's style since Phosphor has none of
// them. Import them from src/icons.ts (`BallPropIcon`, ...); "other props"
// is Phosphor's own triangle there.

import { drawnIcon } from './drawnIcon'

/** A ball, with a highlight so it reads as a ball rather than a plain circle. */
export const BallPropIcon = drawnIcon('BallPropIcon', () => (
  <>
    <circle cx="128" cy="128" r="96" />
    <path d="M72 112 A56 56 0 0 1 112 72" />
  </>
))

/**
 * A club, knob bottom left: the handle a single line ending in a solid knob,
 * then the cone widening into the body, and the short cone up to the flat top.
 */
export const ClubPropIcon = drawnIcon('ClubPropIcon', (color) => (
  <g transform="translate(128 128) rotate(45)">
    <path d="M-18 -115.2 H18 L27 -86.4 C34.2 -72 34.2 -45 25.2 -27 L1.8 27 H-1.8 L-25.2 -27 C-34.2 -45 -34.2 -72 -27 -86.4 Z" />
    <path d="M0 27 V104.4" />
    <rect x="-18" y="108" width="36" height="16" rx="6" fill={color} />
  </g>
))

/** A ring, flat and face on: two circles, one inside the other. */
export const RingPropIcon = drawnIcon('RingPropIcon', () => (
  <>
    <circle cx="128" cy="128" r="96" />
    <circle cx="128" cy="128" r="60" />
  </>
))

/**
 * A diabolo on its side: two bowls joined at the axle. We look into the left
 * one, so its whole rim shows, and at the outside of the right one, so only
 * the near half of its rim does.
 */
export const DiaboloPropIcon = drawnIcon('DiaboloPropIcon', () => (
  <>
    <ellipse cx="48" cy="128" rx="16" ry="72" />
    <path d="M48 56 C88 56 112 88 116 112 H140 C144 88 168 56 208 56 A16 72 0 0 1 208 200 C168 200 144 168 140 144 H116 C112 168 88 200 48 200" />
  </>
))

/** A poi: the finger loop, the cord and the ball. */
export const PoiPropIcon = drawnIcon('PoiPropIcon', () => (
  <>
    <circle cx="64" cy="56" r="16" />
    <path d="M75 67 L136 128" />
    <circle cx="164" cy="156" r="40" />
  </>
))

/** A hoop, tilted away so it reads as thin and flat, apart from a ring. */
export const HoopPropIcon = drawnIcon('HoopPropIcon', () => (
  <ellipse cx="128" cy="128" rx="104" ry="36" />
))

/** Bounce juggling: a ball and the path it bounced along, off the floor. */
export const BouncePropIcon = drawnIcon('BouncePropIcon', () => (
  <>
    <path d="M24 216 H232" />
    <path d="M36 56 Q92 56 116 184 Q132 100 160 96" />
    <circle cx="192" cy="96" r="28" />
  </>
))

/** A plate spinning on its stick. */
export const PlatePropIcon = drawnIcon('PlatePropIcon', () => (
  <>
    <ellipse cx="128" cy="80" rx="96" ry="32" />
    <path d="M128 112 V224" />
  </>
))
