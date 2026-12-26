import { drawnIcon } from './drawnIcon'

/** A pyramid of rows, a triangle with two stripes: pyramid practice (#556), which Phosphor lacks. */
export const PyramidIcon = drawnIcon('PyramidIcon', () => (
  <>
    <path d="M128 32 L232 216 H24 Z" />
    <path d="M92 96 H164 M58 156 H198" />
  </>
))
