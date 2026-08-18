const PALETTE = ['blue', 'grape', 'green', 'orange', 'pink', 'teal', 'cyan', 'yellow', 'red', 'indigo']

/** Deterministic color per tag id, stable across renames since it's keyed off id. */
export function tagColor(id: string): string {
  let hash = 0
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0
  }
  return PALETTE[Math.abs(hash) % PALETTE.length]
}
