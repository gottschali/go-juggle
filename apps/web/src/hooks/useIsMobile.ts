import { useMatches } from '@mantine/core'

/**
 * True below the theme's `sm` breakpoint, the same line `hiddenFrom="sm"`,
 * `visibleFrom="sm"` and responsive style props (`{ base, sm }`) draw, so a
 * prop switched in JS agrees with the CSS around it. Prefer those CSS
 * mechanisms for layout; use this only for props CSS cannot reach, such as a
 * Modal's `fullScreen`.
 *
 * The app has no server rendering, so the viewport is read on the first
 * render rather than in an effect: nothing flashes the desktop layout first.
 */
export function useIsMobile(): boolean {
  return useMatches({ base: true, sm: false }, { getInitialValueInEffect: false })
}
