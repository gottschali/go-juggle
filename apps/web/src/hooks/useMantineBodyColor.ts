import { useEffect, useState } from 'react'

const readBodyColor = () =>
  getComputedStyle(document.documentElement).getPropertyValue('--mantine-color-body').trim()

/**
 * Reads Mantine's own `--mantine-color-body` CSS variable rather than
 * hardcoding an approximate hex per color scheme, so consumers that need an
 * exact page-matching color (e.g. the animator's three.js scene background,
 * which can't itself live in CSS) stay in sync with the real theme.
 *
 * Deliberately does NOT key off `useComputedColorScheme` + a memo: that value
 * is already resolved (and stable) on the very first render whenever the
 * scheme doesn't change mid-session, so a memo gated on it only ever reads
 * the DOM once -- and if that one read races ahead of Mantine actually
 * setting the `data-mantine-color-scheme` attribute (observed in practice:
 * an empty string, permanently, not just transiently), it never gets a
 * second chance to correct itself. A `MutationObserver` on the attribute
 * itself is the real external system to subscribe to.
 */
export function useMantineBodyColor(): string {
  const [color, setColor] = useState(readBodyColor)

  useEffect(() => {
    // Corrects a real (not just theoretical) race: useState's initializer
    // above can run before Mantine's own effect sets the color-scheme
    // attribute, and if no attribute mutation happens afterward in a given
    // session, the MutationObserver below never fires to fix it up.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setColor(readBodyColor())
    const observer = new MutationObserver(() => setColor(readBodyColor()))
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-mantine-color-scheme', 'class', 'style'],
    })
    return () => observer.disconnect()
  }, [])

  return color
}
