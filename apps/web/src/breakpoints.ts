import i18next from 'i18next'
/**
 * The app's breakpoints: the one place a screen width is named.
 *
 * Three consumers read this, so they cannot disagree:
 * - the Mantine theme (src/theme.ts), behind responsive style props
 *   (`w={{ base: '100%', sm: 220 }}`), `hiddenFrom`/`visibleFrom` and
 *   `useMatches`;
 * - PostCSS (vite.config.ts), as `$mantine-breakpoint-*` in CSS modules,
 *   usually through `@mixin smaller-than $mantine-breakpoint-sm`;
 * - `media` below, for the rare `useMediaQuery` a prop needs.
 *
 * Kept free of imports: vite.config.ts loads it in Node.
 */
export const breakpoints = {
  xs: '36em',
  sm: '48em',
  md: '62em',
  lg: '75em',
  xl: '88em',
} as const

export type Breakpoint = keyof typeof breakpoints

/** The `$mantine-breakpoint-*` variables postcss-simple-vars defines. */
export const breakpointCssVariables = Object.fromEntries(
  Object.entries(breakpoints).map(([name, value]) => [`mantine-breakpoint-${name}`, value]),
)

/**
 * Media queries for `useMediaQuery`. The linter rejects a literal one anywhere
 * else (local/no-media-query-literals); add it here.
 */
export const media = {
  /** Narrower than the breakpoint, as Mantine's `hiddenFrom` and `smaller-than` draw it. */
  below: (bp: Breakpoint) =>
    i18next.t('ui.maxwidthCalcVal01px', '(max-width: calc({{val}} - 0.1px))', {
      val: breakpoints[bp],
    }),
  /** At least as wide as the breakpoint, as `visibleFrom` and `larger-than` draw it. */
  from: (bp: Breakpoint) =>
    i18next.t('ui.minwidthVal', '(min-width: {{val}})', { val: breakpoints[bp] }),
  /** A finger rather than a mouse is the main pointer. */
  coarsePointer: '(pointer: coarse)',
}
