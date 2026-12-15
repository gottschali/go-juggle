#!/usr/bin/env node
// Extracts the patterns Juggling Lab's pattern lists write event by event
// (`<line notation="jml">`) into jl-jml.json next to this script: each one's
// JML <pattern> as it is, and the siteswap its events are fitted onto.
// @gojuggle/jif-io's jml.ts parses them and turns them into choreographies;
// jlPresets.ts makes presets of a selection.
//
// Usage: node packages/animator-presets/data/extract-jl-jml.mjs [path/to/jugglinglab]

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const jlRoot = process.argv[2] ?? join(here, '..', '..', '..', 'references', 'repos', 'jugglinglab')
const sourceFiles = ['basic_solo.jml', 'basic_how to.jml']
const outFile = join(here, 'jl-jml.json')

// Siteswaps for patterns whose <basepattern> does not say it readably:
// Martin's runs its parameters together without the semicolons.
const PATTERN_OVERRIDES = { Martin: '[62]25' }

const unescapeXml = (s) =>
  s
    .replaceAll('&apos;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')

const patterns = []
const skipped = []
for (const file of sourceFiles) {
  const xml = readFileSync(join(jlRoot, 'patterns', file), 'utf8')
  for (const m of xml.matchAll(/<line display="([^"]*)" notation="jml">([\s\S]*?)<\/line>/g)) {
    const title = unescapeXml(m[1])
    const jml = m[2].match(/<pattern>[\s\S]*?<\/pattern>/)?.[0]
    const base = jml?.match(/<basepattern[^>]*>([\s\S]*?)<\/basepattern>/)?.[1]
    const pattern =
      PATTERN_OVERRIDES[title] ?? (base && unescapeXml(base).match(/(?:^|;)pattern=([^;]*)/)?.[1])
    if (!jml || !pattern) {
      skipped.push(title)
      continue
    }
    patterns.push({ title, file, pattern, jml })
  }
}

const doc = {
  _meta: {
    source: `Juggling Lab patterns/{${sourceFiles.join(', ')}} (GPL-2.0, github.com/jkboyce/jugglinglab)`,
    extractor: 'packages/animator-presets/data/extract-jl-jml.mjs',
    note: "Each pattern's JML <pattern> as Juggling Lab writes it, and the siteswap @gojuggle/jif-io's jmlToChoreo fits its events onto.",
    skipped: { reason: 'no base siteswap', titles: skipped },
  },
  patterns,
}

writeFileSync(outFile, JSON.stringify(doc, null, 2) + '\n')
console.log(`wrote ${patterns.length} patterns to ${outFile}, skipped ${skipped.length}`)
