import type { Tag } from '../api/types'
import { HandSideIcon } from '../icons'
import { tagSide } from '../lib/tagColor'

/**
 * A hand for the built-in left/right tags, mirrored for the left, so a
 * one-sided trick's side reads at a glance; nothing for other tags.
 */
export function TagSideIcon({ tag, size = 12 }: { tag: Tag; size?: number }) {
  const side = tagSide(tag)
  if (!side) return null
  return (
    <HandSideIcon
      size={size}
      aria-hidden
      style={side === 'left' ? { transform: 'scaleX(-1)' } : undefined}
    />
  )
}
