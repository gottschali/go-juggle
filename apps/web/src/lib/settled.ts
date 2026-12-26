/** How long after the page's load event it is taken to have settled. */
const SETTLE_MS = 5000

/**
 * Runs `work` once the page has loaded and had time to fetch and draw what it
 * shows: started earlier, it would compete with the page for a phone's
 * processor and connection.
 */
export function whenSettled(work: () => void) {
  const wait = () => setTimeout(work, SETTLE_MS)
  if (document.readyState === 'complete') wait()
  else window.addEventListener('load', wait, { once: true })
}
