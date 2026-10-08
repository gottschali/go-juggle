const PALETTE = ['blue', 'grape', 'green', 'orange', 'pink', 'teal', 'cyan', 'yellow', 'red', 'indigo']

/** Deterministic color per tag id, stable across renames since it's keyed off id. */
export function tagColor(id: string): string {
  let hash = 0
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0
  }
  return PALETTE[Math.abs(hash) % PALETTE.length]
}

/**
 * The side a tag marks, for the built-in "left" and "right" tags of
 * one-sided tricks (see internal/builtin), null for any other tag.
 */
export function tagSide(tag: { name: string; isFixed: boolean }): 'left' | 'right' | null {
  if (!tag.isFixed) return null
  return tag.name === 'left' || tag.name === 'right' ? tag.name : null
}
