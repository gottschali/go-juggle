/**
 * The app shell's measures, shared by App.tsx and the prerendered pages
 * (PrerenderedShell.tsx), which have to put everything where the app will.
 */
export const shellHeader = {
  // 64px of bar below whatever the notch takes (theme.module.css).
  height: 'calc(4rem + env(safe-area-inset-top))',
}
export const shellNavbar = { width: 260, breakpoint: 'sm' } as const
export const shellPadding = 'md'
/** The height of the screen below the header. */
export const shellContentHeight = `calc(100dvh - ${shellHeader.height})`
