// A size budget for the first load: the JavaScript every visitor downloads
// before anything renders, whichever page they opened.
//
// That is the entry chunk plus the chunks it statically imports, which Vite
// lists in index.html as <link rel="modulepreload">. Mini apps, their pages
// and the WASM module load on demand (see src/appRegistry.ts) and so are not
// counted; the point of the budget is that they stay that way. Run it after
// `pnpm run build`; CI runs it on every pull request.

import { gzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * The budget, in gzipped KiB. Raise it only with a reason: the number is
 * here so that pulling a heavy dependency (three.js, d3, ...) back into the
 * first load fails the build instead of going unnoticed.
 *
 * 301 since the date pickers (#261): the pickers themselves load with the
 * pages that use them, but their defaults sit in the theme, and lazy-loading
 * the header's end-session dialog splits a few shared chunks.
 */
const BUDGET_KIB = 301

const dist = join(dirname(fileURLToPath(import.meta.url)), '../../../static/app')

const html = readFileSync(join(dist, 'index.html'), 'utf8')
const entry = html.match(/<script type="module"[^>]*\bsrc="([^"]+)"/)?.[1]
if (!entry) {
  console.error(`no module entry script in ${join(dist, 'index.html')}: did the build run?`)
  process.exit(1)
}
const preloaded = [...html.matchAll(/<link rel="modulepreload"[^>]*\bhref="([^"]+)"/g)].map(
  (m) => m[1],
)

// The hrefs are server paths under the configured base; the file is at the
// same path inside the build directory.
const gzippedSize = (href) =>
  gzipSync(readFileSync(join(dist, href.replace(/^.*\/assets\//, 'assets/')))).length

const files = [entry, ...preloaded].map((href) => ({ href, size: gzippedSize(href) }))
const total = files.reduce((sum, f) => sum + f.size, 0)
const kib = total / 1024

const budget = BUDGET_KIB * 1024
console.log(`first-load JavaScript: ${kib.toFixed(1)} KiB gzipped in ${files.length} chunks`)
console.log(`budget:                ${BUDGET_KIB} KiB`)

if (total > budget) {
  console.error(`\nover budget by ${((total - budget) / 1024).toFixed(1)} KiB. The largest chunks:`)
  for (const f of files.sort((a, b) => b.size - a.size).slice(0, 10)) {
    console.error(`  ${(f.size / 1024).toFixed(1).padStart(7)} KiB  ${f.href}`)
  }
  console.error(
    '\nSomething eagerly imported is probably new. Import it with a dynamic\n' +
      'import() so it gets its own chunk, or raise BUDGET_KIB deliberately.',
  )
  process.exit(1)
}
