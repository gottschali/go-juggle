// How much of the layout viewport an on-screen keyboard covers, in px.
//
// Android Chrome shrinks the layout viewport for the keyboard
// (`interactive-widget=resizes-content` in index.html), so `innerHeight`
// follows the visual viewport and this is 0 there. iOS Safari ignores that
// setting: the layout viewport keeps its height and only the visual viewport
// shrinks (and pans), so the difference is the keyboard.
export function keyboardInset(
  innerHeight: number,
  visualHeight: number,
  visualOffsetTop: number,
): number {
  const inset = Math.round(innerHeight - visualHeight - visualOffsetTop)
  // Pinch zoom shrinks the visual viewport too, and is no keyboard.
  return inset > 0 ? inset : 0
}

/**
 * Publishes the keyboard's height as `--keyboard-inset` on the root element,
 * which the bottom-sheet Modal (theme.module.css) uses to stay above it.
 * Returns a cleanup function.
 */
export function trackKeyboardInset(): () => void {
  const vv = window.visualViewport
  if (!vv) return () => undefined
  const root = document.documentElement
  const update = () => {
    // A zoomed-in page is not a keyboard: leave the sheet alone.
    const inset = vv.scale > 1.01 ? 0 : keyboardInset(window.innerHeight, vv.height, vv.offsetTop)
    root.style.setProperty('--keyboard-inset', `${inset}px`)
  }
  update()
  vv.addEventListener('resize', update)
  vv.addEventListener('scroll', update)
  return () => {
    vv.removeEventListener('resize', update)
    vv.removeEventListener('scroll', update)
    root.style.removeProperty('--keyboard-inset')
  }
}
