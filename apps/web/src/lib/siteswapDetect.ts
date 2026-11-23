// Telling a siteswap apart from free text (a trick name, a search term)
// before asking the WASM module whether it really is one. No React/DOM
// dependencies.

/**
 * Characters a siteswap can be written with: throws, sync/multiplex brackets,
 * x, *, ! and commas, a passing pattern's <3p|3p> and a polyrhythm's {4,4}.
 */
const SITESWAP_CHARS = /^[0-9a-z()[\]<>|{},*!]+$/i

/**
 * Whether text could be a siteswap at all, a cheap syntactic check before
 * the WASM validation. Words are almost always valid letter-only patterns
 * ("abc" is an 11-ball siteswap), so a candidate needs at least one digit
 * and no whitespace: "531" and "(4,2x)*" pass, "5 ball cascade" and
 * "cascade" don't.
 */
export function looksLikeSiteswap(text: string): boolean {
  const trimmed = text.trim()
  return (
    trimmed.length > 0 &&
    trimmed.length <= 64 &&
    SITESWAP_CHARS.test(trimmed) &&
    /[0-9]/.test(trimmed)
  )
}
