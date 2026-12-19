// The siteswap concepts, drawn in Phosphor's style since Phosphor has none of
// them: a circle is a state, a solid dot a prop, an arrow a throw. Import them
// from src/icons.ts (`PrimeIcon`, ...), which takes Phosphor's own icon for
// the concepts it has one for.

import { drawnIcon } from './drawnIcon'

/** A state: a node of the state graph, with a schedule of landings in it. */
export const StateIcon = drawnIcon('StateIcon', () => (
  <>
    <circle cx="128" cy="128" r="100" />
    <rect x="76" y="68" width="32" height="48" rx="16" />
    <path d="M152 76 L168 68 V116" />
    <path d="M84 148 L100 140 V188" />
    <rect x="148" y="140" width="32" height="48" rx="16" />
  </>
))

/** The ground state: a throw leads from it straight back to it. */
export const GroundStateIcon = drawnIcon('GroundStateIcon', () => (
  <>
    <circle cx="128" cy="172" r="60" />
    <path d="M84 100 C84 4 172 4 172 92" />
    <path d="M140 72 L172 96 L200 68" />
  </>
))

/** An excited state: it takes a throw to get into it. */
export const ExcitedIcon = drawnIcon('ExcitedIcon', () => (
  <>
    <path d="M12 60 H24 Q40 60 40 76 V132 Q40 148 56 148 H72" />
    <path d="M52 124 L76 148 L52 172" />
    <circle cx="176" cy="148" r="72" />
    <path d="M128 128 L136 124 V172" />
    <rect x="160" y="124" width="32" height="48" rx="16" />
    <path d="M208 128 L216 124 V172" />
  </>
))

/** A transition: the throw from one state to another. */
export const TransitionIcon = drawnIcon('TransitionIcon', () => (
  <>
    <circle cx="52" cy="128" r="36" />
    <circle cx="204" cy="128" r="36" />
    <path d="M108 128 H148" />
    <path d="M124 100 L152 128 L124 156" />
  </>
))

/** A prime siteswap: one loop through its states. */
export const PrimeIcon = drawnIcon('PrimeIcon', () => (
  <>
    <circle cx="56" cy="92" r="32" />
    <circle cx="200" cy="92" r="32" />
    <circle cx="128" cy="208" r="32" />
    <path d="M76 44 Q128 4 176 40" />
    <path d="M180 12 V44 H148" />
    <path d="M212 144 Q212 180 184 200" />
    <path d="M184 172 V200 H212" />
    <path d="M76 204 Q44 184 44 148" />
    <path d="M20 168 L44 144 L68 168" />
  </>
))

/** A composite siteswap: two loops that share a state. */
export const CompositeIcon = drawnIcon('CompositeIcon', () => (
  <>
    <circle cx="128" cy="128" r="24" />
    <circle cx="60" cy="56" r="20" />
    <circle cx="60" cy="200" r="20" />
    <circle cx="196" cy="56" r="20" />
    <circle cx="196" cy="200" r="20" />
    <path d="M80 56 Q112 60 120 104" />
    <path d="M176 56 Q144 60 136 104" />
    <path d="M120 152 Q112 196 80 200" />
    <path d="M136 152 Q144 196 176 200" />
    <path d="M44 172 Q28 136 40 100" />
    <path d="M16 116 L42 96 L60 124" />
    <path d="M212 172 Q228 136 216 100" />
    <path d="M240 116 L214 96 L196 124" />
  </>
))

/** Async: one prop goes up while the other comes down. */
export const AsyncIcon = drawnIcon('AsyncIcon', (color) => (
  <>
    <circle cx="72" cy="196" r="28" fill={color} />
    <path d="M72 168 V36" />
    <path d="M36 72 L72 36 L108 72" />
    <circle cx="184" cy="60" r="28" fill={color} />
    <path d="M184 88 V220" />
    <path d="M148 184 L184 220 L220 184" />
  </>
))

/** Sync: both props go up at once. */
export const SyncIcon = drawnIcon('SyncIcon', (color) => (
  <>
    <circle cx="72" cy="196" r="28" fill={color} />
    <path d="M72 168 V36" />
    <path d="M36 72 L72 36 L108 72" />
    <circle cx="184" cy="196" r="28" fill={color} />
    <path d="M184 168 V36" />
    <path d="M148 72 L184 36 L220 72" />
  </>
))

/** An orbit: a high throw one way and a low one back, over and over. */
export const OrbitIcon = drawnIcon('OrbitIcon', () => (
  <>
    <path d="M32 212 C80 -24 176 -24 224 212" />
    <path d="M187 188 L224 212 L244 172" />
    <path d="M224 212 C176 120 80 120 32 212" />
    <path d="M16 168 L32 212 L76 200" />
  </>
))

/** A multiplex: several props thrown from one hand at once. */
export const MultiplexIcon = drawnIcon('MultiplexIcon', (color) => (
  <>
    <circle cx="128" cy="204" r="28" fill={color} />
    <path d="M116 176 Q104 80 24 40" />
    <path d="M140 176 Q152 80 232 40" />
    <path d="M104 188 Q80 132 28 120" />
    <path d="M152 188 Q176 132 228 120" />
  </>
))

/** A fractional throw: the half beat of a 4.5. */
export const FractionalThrowIcon = drawnIcon('FractionalThrowIcon', (color) => (
  <>
    <circle cx="60" cy="196" r="8" fill={color} />
    <path d="M192 48 H120 L108 124 C124 108 144 104 156 104 A48 48 0 1 1 112 184" />
  </>
))

/** A polyrhythm: three beats against two. */
export const PolyrhythmIcon = drawnIcon('PolyrhythmIcon', (color) => (
  <>
    <path d="M28 64 H92 L56 112 A40 40 0 1 1 24 176" />
    <circle cx="128" cy="104" r="6" fill={color} />
    <circle cx="128" cy="168" r="6" fill={color} />
    <path d="M164 92 A34 34 0 1 1 226 118 L164 192 H232" />
  </>
))

/** A sprung pattern: a prop on a spring along the bottom of the pattern. */
export const SprungIcon = drawnIcon('SprungIcon', (color) => (
  <>
    <path d="M128 112 V132 L68 148 L188 172 L68 196 L128 212 V232" />
    <circle cx="128" cy="56" r="28" fill={color} />
  </>
))

/** A ladder diagram: the hands' beats up the rails, the throws across. */
export const LadderIcon = drawnIcon('LadderIcon', (color) => (
  <>
    <path d="M56 32 V224 M200 32 V224" />
    <path d="M56 144 L200 48 M56 216 L200 128" />
    <circle cx="56" cy="72" r="12" fill={color} />
    <circle cx="56" cy="144" r="12" fill={color} />
    <circle cx="56" cy="216" r="12" fill={color} />
    <circle cx="200" cy="48" r="12" fill={color} />
    <circle cx="200" cy="128" r="12" fill={color} />
    <circle cx="200" cy="200" r="12" fill={color} />
  </>
))
