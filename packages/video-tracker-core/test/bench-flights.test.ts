import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { it } from 'vitest'
import { analyze, flightAt, type DetectionFrame, type PoseFrame } from '../src'
import clips from '../bench/clips.json'

// A look inside, not a test: writes what the tracker made of the
// benchmark's clips, flight by flight and throw by throw, as JSON to the
// directory OUT names, to study why a clip reads as it does. ONLY takes the
// names of the clips wanted, with commas between.
//
//   OUT=/tmp/flights ONLY=70706 pnpm exec vitest run test/bench-flights.test.ts

const dir =
  process.env.BENCH && process.env.BENCH !== '1'
    ? process.env.BENCH
    : join(homedir(), 'Videos/Juggling/bench')

interface Dump {
  pose?: PoseFrame[]
  anyColor: DetectionFrame[]
  ofColor?: DetectionFrame[]
}

it.skipIf(!process.env.OUT)('writes out the flights of the clips', { timeout: 900_000 }, () => {
  const only = process.env.ONLY?.split(',')
  for (const clip of clips) {
    const file = join(dir, `${clip.name}.json`)
    if ('exclude' in clip || !existsSync(file) || (only && !only.includes(clip.name))) continue
    const dump = JSON.parse(readFileSync(file, 'utf8')) as Dump
    const hands = dump.pose ? { pose: dump.pose } : {}
    const first = analyze(dump.anyColor, { ...hands, passes: 1 })
    const result = analyze(dump.ofColor ?? dump.anyColor, { ...hands, gravityPx: first.gravityPx })
    const out = {
      name: clip.name,
      siteswap: clip.siteswap,
      balls: result.balls,
      beatSec: result.beatSec,
      pxPerMetre: result.pxPerMetre,
      flights: result.flights.map((f) => ({
        ...f,
        catchAt: flightAt(f, f.tCatch),
      })),
      throws: result.throws,
      catches: result.catches,
    }
    writeFileSync(join(process.env.OUT!, `${clip.name}.json`), JSON.stringify(out))
  }
})
