import { whenSettled } from './settled'

/**
 * Registers the service worker (built by vite-plugin-pwa, vite.config.ts)
 * once the page has settled. On a first visit it fetches the whole app for
 * offline use, some 6 MB, which would hold up the page being opened. A
 * browser that has it already runs it from the start, whenever this is.
 */
export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return
  const base = import.meta.env.BASE_URL
  whenSettled(() => void navigator.serviceWorker.register(`${base}sw.js`, { scope: base }))
}
