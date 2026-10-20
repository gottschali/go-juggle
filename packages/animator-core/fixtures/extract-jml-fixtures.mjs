#!/usr/bin/env node
// Extracts selected <pattern> blocks from Juggling Lab's patternlist files
// into standalone JML fixture documents under jml/ next to this script, and
// copies passist's JIF examples into @gojuggle/jif-io's fixtures/jif/. See
// README.md here.
//
// Usage: node packages/animator-core/fixtures/extract-jml-fixtures.mjs [references/repos dir]

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const reposRoot = process.argv[2] ?? join(here, '..', '..', '..', 'references', 'repos')
const jlPatterns = join(reposRoot, 'jugglinglab', 'patterns')

// display-attribute of the <line>, source file, output slug, feature it covers
const picks = [
  ['3-ball Flash', 'basic_solo.jml', 'flash-333355500', 'delay + switchdelay symmetry, pperm'],
  ['Eating an apple', 'basic_solo.jml', 'eating-an-apple', 'basepattern + hand-edited events'],
  ['Yo-Yo', 'basic_solo.jml', 'yo-yo', 'holding transitions'],
  [
    '2-in-1-Hand Tennis',
    'basic_solo.jml',
    'two-in-one-hand-tennis',
    'one-handed pattern, idle hand',
  ],
  [
    'Burke&apos;s Barrage',
    'basic_solo.jml',
    'burkes-barrage',
    'carries with large hand excursions',
  ],
  [
    'Rubenstein&apos;s Revenge',
    'basic_solo.jml',
    'rubensteins-revenge',
    'dense intermediate hand events',
  ],
  ['Clawing 423', 'basic_solo.jml', 'clawing-423', 'claw catch styling'],
  ['Simple Multiplex', 'basic_solo.jml', 'simple-multiplex', 'multiplex throw/catch events'],
  ['Martin', 'basic_solo.jml', 'martin', 'multiplex + sync combination'],
  ['Highlighted balls', 'jboyce_Juggling Lab demo.jml', 'highlighted-balls', 'per-prop colors'],
  ['Bounced yo-yo', 'jboyce_Juggling Lab demo.jml', 'bounced-yo-yo', 'bounce throws + holds'],
  ['(4,4)', 'jboyce_Juggling Lab demo.jml', 'sync-44', 'sync JML events'],
  [
    '(4B,2)(2x,4)*',
    'Alanz_3BallBounce V 2Edit.jml',
    'bounce-sync-4b2',
    'bounce modifier in sync pattern',
  ],
  ['[54]2022', 'Alanz_Multiplex etcetera.jml', 'multiplex-54-2022', 'async multiplex'],
  ['(6x,4)*', 'Alanz_Synchronous Favorites.jml', 'sync-6x4-star', 'sync star shorthand base'],
]

const outJml = join(here, 'jml')
const outJif = join(here, '..', '..', 'jif-io', 'fixtures', 'jif')
mkdirSync(outJml, { recursive: true })
mkdirSync(outJif, { recursive: true })

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const cache = new Map()
function fileText(name) {
  if (!cache.has(name)) cache.set(name, readFileSync(join(jlPatterns, name), 'utf8'))
  return cache.get(name)
}

let written = 0
for (const [display, file, slug, feature] of picks) {
  const xml = fileText(file)
  const re = new RegExp(
    `<line display="${escapeRe(display)}" notation="jml">\\s*([\\s\\S]*?)</line>`,
  )
  const m = xml.match(re)
  if (!m) {
    console.error(`NOT FOUND: "${display}" in ${file}`)
    continue
  }
  const doc = `<?xml version="1.0"?>\n<!-- from Juggling Lab patterns/${file} (GPL-2.0); feature: ${feature} -->\n<jml version="3">\n${m[1].trim()}\n</jml>\n`
  writeFileSync(join(outJml, `${slug}.jml`), doc)
  written++
}
console.log(`wrote ${written}/${picks.length} JML fixtures to ${outJml}`)

const jifSrc = join(reposRoot, 'passist', 'static', 'api', 'examples')
// Some upstream examples (6x4.jif) have trailing commas; the fixtures are
// kept strict JSON, which is all parseJif accepts.
const stripTrailingCommas = (text) => text.replace(/,(\s*[\]}])/g, '$1')
for (const f of readdirSync(jifSrc).filter((f) => f.endsWith('.jif'))) {
  writeFileSync(join(outJif, f), stripTrailingCommas(readFileSync(join(jifSrc, f), 'utf8')))
  console.log(`copied ${f}`)
}
