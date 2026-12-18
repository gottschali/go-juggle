/**
 * Fractions as a pattern writes them: a superscript numerator, the fraction
 * slash and a subscript denominator, 4²⁄₃ for four and two thirds. Typed
 * 2/3 is turned into ²⁄₃ as the denominator is typed.
 */
export const superscriptDigits = '⁰¹²³⁴⁵⁶⁷⁸⁹'
export const subscriptDigits = '₀₁₂₃₄₅₆₇₈₉'
export const fractionSlash = '⁄'

/** What replaces a stretch of text: `text` in place of start up to end. */
export interface TextEdit {
  start: number
  end: number
  text: string
}

const isDigit = (char: string | undefined) => char !== undefined && /^[0-9]$/.test(char)
const isSubscript = (char: string | undefined) => !!char && subscriptDigits.includes(char)
const isSuperscript = (char: string | undefined) => !!char && superscriptDigits.includes(char)

/**
 * A digit typed at `at` as a fraction: after 2/ it starts the denominator,
 * ²⁄₃ for 2/3, the one digit before the slash as the numerator (42/3 is
 * 4²⁄₃); after a denominator it goes on with it. Null for any other digit.
 */
export function fractionDigit(text: string, at: number, digit: string): TextEdit | null {
  if (!isDigit(digit)) return null
  const sub = subscriptDigits[Number(digit)]
  if (isSubscript(text[at - 1])) return { start: at, end: at, text: sub }
  if (text[at - 1] === '/' && isDigit(text[at - 2])) {
    return {
      start: at - 2,
      end: at,
      text: superscriptDigits[Number(text[at - 2])] + fractionSlash + sub,
    }
  }
  return null
}

/**
 * Backspace at `at` on a fraction's only denominator digit: back to what was
 * typed before it, ²⁄₃ to 2/. Null anywhere else, where one character goes.
 */
export function fractionBackspace(text: string, at: number): TextEdit | null {
  if (!isSubscript(text[at - 1]) || text[at - 2] !== fractionSlash) return null
  let start = at - 2
  while (isSuperscript(text[start - 1])) start--
  const numerator = Array.from(text.slice(start, at - 2), (char) =>
    String(superscriptDigits.indexOf(char)),
  ).join('')
  return { start, end: at, text: numerator + '/' }
}
