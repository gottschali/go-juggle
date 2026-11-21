import type { Tag } from '../api/types'
import { tagPalette } from '../colors'

/**
 * A palette color derived from a key: a tag's id (stable across renames), a
 * username (UserAvatar). The same key always gets the same color.
 */
export function derivedColor(id: string): string {
  let hash = 0
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0
  }
  return tagPalette[Math.abs(hash) % tagPalette.length]
}

/**
 * A tag's color: the one the user picked, or one derived from its id for
 * a tag they never colored. A color the palette doesn't have (an older
 * one, a name from another release) falls back to the derived one, so a
 * tag always reads as a color this app knows.
 */
export function tagColor(tag: Pick<Tag, 'id' | 'color'>): string {
  if (tag.color && (tagPalette as string[]).includes(tag.color)) return tag.color
  return derivedColor(tag.id)
}
