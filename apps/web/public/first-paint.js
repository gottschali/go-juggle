// What the prerendered pages (src/prerender.tsx) need to know about this device
// before they paint. A file rather than an inline script, which the
// Content-Security-Policy forbids.
;(() => {
  const root = document.documentElement
  const stored = (key) => {
    try {
      return localStorage.getItem(key)
    } catch {
      return null // Storage is blocked: the defaults.
    }
  }
  // The color scheme the app will start in: Mantine's stored choice, or the
  // system's.
  const scheme = stored('mantine-color-scheme-value')
  const dark =
    scheme === 'dark' || (scheme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
  root.setAttribute('data-mantine-color-scheme', dark ? 'dark' : 'light')
  // Whether the navbar is closed on a wide screen (App.tsx).
  if (stored('navbar-desktop-opened') === 'false') root.setAttribute('data-navbar-closed', '')
})()
