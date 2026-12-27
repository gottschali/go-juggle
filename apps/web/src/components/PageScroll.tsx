import { useLayoutEffect, useState } from 'react'
import { ScrollRestoration, useLocation, type Location } from 'react-router-dom'

const STORAGE_KEY = 'scroll-positions'

/** The router calls the page of every new visit "default", so those go by their address. */
const positionKey = ({ key, pathname, search }: Location) =>
  key === 'default' ? pathname + search : key

/**
 * Where a reload, or the way back from another site, still has to scroll to.
 * The browser goes there itself, on the prerendered page, unless that one is
 * too short for it. A new visit opens at the top.
 */
function scrollLeftToDo(key: string): number | undefined {
  const [visit] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
  if (visit?.type === 'navigate' || window.location.hash) return undefined
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, number>
    const lowest = document.documentElement.scrollHeight - window.innerHeight
    return saved[key] > lowest ? saved[key] : undefined
  } catch {
    return undefined // Storage is blocked.
  }
}

/**
 * A new page opens at its top; back and forward return to where it was left.
 * The page a visit starts on is not the router's to scroll (`hydrationData` in
 * main.tsx): it would first go to the top of what is being read.
 */
export function PageScroll() {
  const location = useLocation()
  // Read in the first render, while the prerendered page is still there.
  const [first] = useState(() => scrollLeftToDo(positionKey(location)))
  useLayoutEffect(() => {
    if (first !== undefined) window.scrollTo(0, first)
  }, [first])
  return <ScrollRestoration storageKey={STORAGE_KEY} getKey={positionKey} />
}
