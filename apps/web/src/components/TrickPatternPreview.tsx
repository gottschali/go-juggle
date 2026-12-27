import type { Trick } from '../api/types'
import { fromTrickAnimation } from '../lib/animatorSettings'
import { PatternPreview } from './PatternPreview'

/**
 * A trick's pattern as the trick is juggled: its own movement, prop and spin.
 * Nothing for a trick without a siteswap. On a list for a prop, pass the
 * trick as it is shown there (shownWith).
 */
export function TrickPatternPreview({
  trick,
  ...view
}: {
  trick: Pick<Trick, 'siteswap' | 'animation' | 'prop'>
  size?: number
  figure?: boolean
}) {
  if (!trick.siteswap) return null
  const motion = fromTrickAnimation(trick.animation, trick.prop)
  return <PatternPreview pattern={trick.siteswap} motion={motion} prop={motion.prop} {...view} />
}
