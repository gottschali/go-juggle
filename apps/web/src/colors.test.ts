import { describe, expect, it } from 'vitest'
import { ORBIT_COLORS } from '@gojuggle/animator-core'
import { animatorPropColors, cssColorVariables, themeVar } from './colors'

// The CSS counterpart of the no-color-literals lint rule: stylesheets
// take colors from src/colors.ts too, through the --color-* variables it
// registers (cssColorVariables), or Mantine's own semantic ones.
// The glob only lists the files; they're read as text, since importing a
// CSS module gives its class names, not its source. node:fs is imported
// through a computed specifier: the app's tsconfig has no Node types.
const paths = Object.keys(import.meta.glob('./**/*.css'))
const fsSpecifier = 'node:fs/promises'
const { readFile } = (await import(/* @vite-ignore */ fsSpecifier)) as {
  readFile: (path: URL, encoding: 'utf8') => Promise<string>
}
const stylesheets: Record<string, string> = Object.fromEntries(
  await Promise.all(
    paths.map(async (p) => [p, await readFile(new URL(p, import.meta.url), 'utf8')] as const),
  ),
)

const COLOR_LITERAL =
  /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(|--mantine-color-(?:dark|gray|red|pink|grape|violet|indigo|blue|cyan|teal|green|lime|yellow|orange)-|:\s*(?:white|black|red|blue|green|gray|grey)\s*;/

describe('stylesheets', () => {
  it('found some', () => {
    expect(Object.keys(stylesheets).length).toBeGreaterThan(5)
  })

  it.each(Object.entries(stylesheets))('%s uses no color literals', (_path, css) => {
    const offending = css
      .split('\n')
      .map((line, i) => [i + 1, line] as const)
      .filter(([, line]) => COLOR_LITERAL.test(line))
      .map(([n, line]) => `${n}: ${line.trim()}`)
    expect(offending).toEqual([])
  })

  it('only uses --color-* variables colors.ts registers', () => {
    for (const [path, css] of Object.entries(stylesheets)) {
      for (const [, name] of css.matchAll(/var\((--color-[a-z0-9-]+)\)/g)) {
        expect(cssColorVariables, `${path} uses ${name}`).toHaveProperty([name])
      }
    }
  })
})

describe('themeVar', () => {
  it('names a shade, or a variant of the whole color', () => {
    expect(themeVar('red.7')).toBe('var(--mantine-color-red-7)')
    expect(themeVar('teal')).toBe('var(--mantine-color-teal-filled)')
    expect(themeVar('grape', 'light')).toBe('var(--mantine-color-grape-light)')
  })

  it('keeps animatorPropColors in sync with animator-core ORBIT_COLORS', () => {
    expect(animatorPropColors).toEqual(ORBIT_COLORS)
  })
})
