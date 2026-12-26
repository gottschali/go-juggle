// Sets the color scheme the app will start in (Mantine's stored choice, or
// the system's) before landing.html's prerendered page paints. A file rather
// than an inline script, which the Content-Security-Policy forbids.
;(() => {
  let stored = null
  try {
    stored = localStorage.getItem('mantine-color-scheme-value')
  } catch {
    // Storage is blocked: the system's scheme.
  }
  const dark =
    stored === 'dark' || (stored !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.setAttribute('data-mantine-color-scheme', dark ? 'dark' : 'light')
})()
