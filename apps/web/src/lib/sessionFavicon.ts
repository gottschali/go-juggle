// The tab's icon while a practice session runs: the app's icon with a
// still dot in its corner, so the session shows from another tab. The
// header's indicator says the same inside the page.

const faviconUrl = `${import.meta.env.BASE_URL}favicon.svg`

/** The dot's radius, as a share of the icon's shorter side. */
const DOT_SHARE = 0.3

/**
 * The SVG with a dot of the given color over its bottom right corner, or
 * null for one without a viewBox to place it by.
 */
export function withDot(svg: string, color: string): string | null {
  const viewBox = /\sviewBox="([^"]+)"/
    .exec(svg)?.[1]
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  const end = svg.lastIndexOf('</svg>')
  if (!viewBox || viewBox.length !== 4 || viewBox.some(Number.isNaN) || end < 0) return null
  const [x, y, w, h] = viewBox
  const r = DOT_SHARE * Math.min(w, h)
  const dot = `<circle cx="${x + w - r}" cy="${y + h - r}" r="${r}" fill="${color}"/>`
  return svg.slice(0, end) + dot + svg.slice(end)
}

let iconSource: Promise<string> | undefined

/** The app's icon as SVG source, fetched once (the service worker precaches it). */
function loadIcon(): Promise<string> {
  iconSource ??= fetch(faviconUrl)
    .then((response) => {
      if (!response.ok) throw new Error(`favicon: ${response.status}`)
      return response.text()
    })
    .catch((error: unknown) => {
      // Ask again next time.
      iconSource = undefined
      throw error
    })
  return iconSource
}

/**
 * Puts a dot of the given color on the tab's icon; the function it
 * returns puts the plain icon back. Best effort: the icon stays as it was
 * when the page has none or the icon can't be read.
 */
export function markFavicon(color: string): () => void {
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  const original = link?.getAttribute('href')
  if (!link || !original) return () => {}
  let restored = false
  loadIcon()
    .then((svg) => {
      const marked = withDot(svg, color)
      if (!restored && marked) link.href = `data:image/svg+xml,${encodeURIComponent(marked)}`
    })
    .catch(() => {})
  return () => {
    restored = true
    link.setAttribute('href', original)
  }
}
