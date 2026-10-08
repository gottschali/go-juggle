/** text cut to at most max characters, ending in "..." when it was longer. */
export function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, Math.max(0, max - 3)).trimEnd()}...`
}

/**
 * Whether text is exactly one grapheme: one character as a reader sees
 * it, like an emoji built from several code points (a project's icon).
 */
export function isSingleGrapheme(text: string): boolean {
  if (text.trim() === '') return false
  const segments = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)]
  return segments.length === 1
}
