import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { it } from 'vitest'
import { analyze, type Analysis, type DetectionFrame, type PoseFrame } from '../src'
import clips from '../bench/clips.json'

// A benchmark, not a test: the tracker run over real clips whose pattern is
// known, to judge a change on all of them rather than on the one it was
// made for. It runs only with BENCH set, to the directory of the dumps or
// to 1 for ~/Videos/Juggling/bench:
//
//   pnpm run bench
//
// A dump is what the browser gave the tracker for a clip, the ball
// candidates and the hands; bench/collect.mjs says how to make one. The
// clips and what is expected of them are in bench/clips.json.

const dir =
  process.env.BENCH && process.env.BENCH !== '1'
    ? process.env.BENCH
    : join(homedir(), 'Videos/Juggling/bench')

interface Dump {
  pose?: PoseFrame[]
  anyColor: DetectionFrame[]
  ofColor?: DetectionFrame[]
}

/** The analysis the browser makes of a clip, from the clip's dump. */
function run(dump: Dump): Analysis {
  const hands = dump.pose ? { pose: dump.pose } : {}
  const firstLook = analyze(dump.anyColor, { ...hands, passes: 1 })
  return analyze(dump.ofColor ?? dump.anyColor, { ...hands, gravityPx: firstLook.gravityPx })
}

/**
 * How much of what was read is the pattern: the share of valued throws that
 * lie in a run of throws, one period long, that is the pattern's throws in
 * order, starting anywhere.
 */
function inPattern(values: (number | undefined)[], pattern: number[]): number {
  const period = pattern.length
  const fits = values.map(() => false)
  for (let start = 0; start + period <= values.length; start++) {
    for (let shift = 0; shift < period; shift++) {
      if (pattern.every((_, k) => values[start + k] === pattern[(k + shift) % period])) {
        for (let k = 0; k < period; k++) fits[start + k] = true
      }
    }
  }
  const valued = values.filter((v) => v !== undefined).length
  return valued === 0 ? 0 : fits.filter(Boolean).length / valued
}

it.skipIf(!process.env.BENCH)(
  'reads the clips whose pattern is known',
  { timeout: 600_000 },
  () => {
    const rows: string[][] = [
      ['clip', 'balls', 'throws', 'valued', 'in pattern', 'most read', 'beats/s', 'right hand'],
    ]
    for (const clip of clips) {
      const file = join(dir, `${clip.name}.json`)
      if (!existsSync(file)) {
        rows.push([clip.name, 'no dump'])
        continue
      }
      const result = run(JSON.parse(readFileSync(file, 'utf8')) as Dump)
      const values = result.throws.map((thr) => thr.value)
      const valued = values.filter((v) => v !== undefined)
      const counts = new Map<number, number>()
      for (const v of valued) counts.set(v, (counts.get(v) ?? 0) + 1)
      const most = [...counts]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([v, n]) => `${v}:${Math.round((100 * n) / valued.length)}%`)
        .join(' ')
      const handed = result.throws.filter((thr) => thr.hand)
      const right = handed.filter((thr) => thr.hand === 'right').length
      rows.push([
        `${clip.name} (${clip.throws.join(' ')})`,
        `${result.balls} of ${clip.balls}`,
        String(result.throws.length),
        String(valued.length),
        `${Math.round(100 * inPattern(values, clip.throws))}%`,
        most,
        result.beatSec ? (1 / result.beatSec).toFixed(1) : '',
        handed.length ? `${Math.round((100 * right) / handed.length)}%` : '',
      ])
    }
    const widths = rows[0].map((_, c) => Math.max(...rows.map((row) => (row[c] ?? '').length)))
    console.log(
      rows.map((row) => row.map((cell, c) => cell.padEnd(widths[c])).join('  ')).join('\n'),
    )
  },
)
