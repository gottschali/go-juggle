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
 * What a clip of a siteswap should read as: how many balls, and the values
 * of the throws that are flights, in order, one period of them.
 *
 * A 0 is an empty beat. A 2 is a ball held and a 1 a ball handed across,
 * and neither is a flight the tracker sees, so the ball's flight before it
 * runs on to that ball's next one: in 7742 the 4 is followed by the 2 and
 * reads 6. When the tracker learns to see 1s this is what has to change.
 */
function expected(siteswap: string): { balls: number; throws: number[] } {
  const heights = [...siteswap].map(Number)
  const period = heights.length
  const beats = 60 * period
  const landing = new Map<number, number>()
  const flights: { beat: number; ball: number }[] = []
  let balls = 0
  for (let beat = 0; beat < beats; beat++) {
    const height = heights[beat % period]
    if (height === 0) continue
    const ball = landing.get(beat) ?? balls++
    landing.set(beat + height, ball)
    if (height >= 3) flights.push({ beat, ball })
  }
  // Each flight's value is the beats to the same ball's next flight.
  const values: number[] = []
  flights.forEach((flight, k) => {
    const next = flights.slice(k + 1).find((later) => later.ball === flight.ball)
    if (next) values.push(next.beat - flight.beat)
  })
  // Past the start, where balls are still coming in, the values repeat.
  const settled = values.slice(10 * period, 40 * period)
  for (let length = 1; length <= settled.length / 2; length++) {
    if (settled.every((v, k) => k + length >= settled.length || v === settled[k + length])) {
      return { balls, throws: settled.slice(0, length) }
    }
  }
  return { balls, throws: settled }
}

/** How far from a catch marked by hand the tracker's may be and still be it, seconds. */
const SAME_CATCH_SEC = 0.15

const middle = (values: number[]): number =>
  [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0

/**
 * The tracker's catches against the ones somebody marked by hand: how many
 * of the marked ones it found, how many more it found between the first and
 * the last of them, and how many outside, where there was no juggling.
 *
 * A hand is late on the key by about the same amount every time, so the
 * marks are first moved by the middle of their distances to the nearest
 * catch found.
 */
function againstLabels(found: number[], marked: number[]) {
  const nearest = (t: number) => found.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a))
  const late = found.length > 0 ? middle(marked.map((t) => t - nearest(t))) : 0
  const shift = Math.abs(late) < 0.3 ? late : 0
  const taken = new Set<number>()
  let hit = 0
  for (const t of marked) {
    let best = -1
    found.forEach((f, k) => {
      if (taken.has(k) || Math.abs(f - (t - shift)) > SAME_CATCH_SEC) return
      if (best < 0 || Math.abs(f - (t - shift)) < Math.abs(found[best] - (t - shift))) best = k
    })
    if (best < 0) continue
    taken.add(best)
    hit++
  }
  const first = marked[0] - shift - 0.3
  const last = marked[marked.length - 1] - shift + 0.3
  const spare = found.filter((_, k) => !taken.has(k))
  return {
    hit,
    extra: spare.filter((t) => t >= first && t <= last).length,
    outside: spare.filter((t) => t < first || t > last).length,
  }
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
      [
        'clip',
        'pattern (as read)',
        'balls',
        'throws',
        'valued',
        'in pattern',
        'most read',
        'beats/s',
        'right hand',
        'catches found',
        'extra',
        'outside',
      ],
    ]
    // What to compare two versions of the tracker by.
    const total = {
      clips: 0,
      ballsRight: 0,
      inPattern: 0,
      flightsOnly: 0,
      flightsOnlyClips: 0,
      marked: 0,
      hit: 0,
      spare: 0,
      base: 0,
      baseClips: 0,
      baseBalls: 0,
    }
    for (const clip of clips) {
      // A clip the tracker is not meant to read is listed, not run.
      if ('exclude' in clip) {
        rows.push([clip.name, clip.siteswap, 'excluded'])
        continue
      }
      const want = expected(clip.siteswap)
      const file = join(dir, `${clip.name}.json`)
      if (!existsSync(file)) {
        rows.push([clip.name, clip.siteswap, 'no dump'])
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
      const share = inPattern(values, want.throws)
      total.clips++
      if (result.balls === want.balls) total.ballsRight++
      total.inPattern += share
      // A cascade or a fountain, every throw the same: what has to be right
      // before anything harder.
      if (clip.siteswap.length === 1) {
        total.base += share
        total.baseClips++
        if (result.balls === want.balls) total.baseBalls++
      }
      // A pattern without holds, handoffs or empty beats is read as it is written.
      if (!/[012]/.test(clip.siteswap)) {
        total.flightsOnly += share
        total.flightsOnlyClips++
      }
      // Catches marked by hand, where somebody did: bench/collect.mjs says how.
      const labelFile = join(dir, `${clip.name}.labels.json`)
      const marked = existsSync(labelFile)
        ? (JSON.parse(readFileSync(labelFile, 'utf8')) as { catches: { t: number }[] }).catches
            .map((label) => label.t)
            .sort((a, b) => a - b)
        : []
      const catches =
        marked.length > 0
          ? againstLabels(
              result.catches.map((c) => c.t),
              marked,
            )
          : undefined
      if (catches) {
        total.marked += marked.length
        total.hit += catches.hit
        total.spare += catches.extra + catches.outside
      }
      rows.push([
        clip.name,
        `${clip.siteswap} (${want.throws.join(' ')})`,
        `${result.balls} of ${want.balls}`,
        // Against how many were thrown, where somebody counted.
        'throwCount' in clip
          ? `${result.throws.length} of ${clip.throwCount}`
          : String(result.throws.length),
        String(valued.length),
        `${Math.round(100 * share)}%`,
        most,
        result.beatSec ? (1 / result.beatSec).toFixed(1) : '',
        handed.length ? `${Math.round((100 * right) / handed.length)}%` : '',
        catches ? `${catches.hit} of ${marked.length}` : '',
        catches ? String(catches.extra) : '',
        catches ? String(catches.outside) : '',
      ])
    }
    const percent = (sum: number, n: number) => `${Math.round((100 * sum) / Math.max(1, n))}%`
    if (total.marked > 0) {
      console.log(
        `catches: ${total.hit} of the ${total.marked} marked by hand found ` +
          `(${percent(total.hit, total.marked)}), ${total.spare} found that were not marked`,
      )
    }
    console.log(
      `cascades and fountains (${total.baseClips} clips): in pattern on average ` +
        `${percent(total.base, total.baseClips)}, balls right on ${total.baseBalls}`,
    )
    console.log(
      `balls right on ${total.ballsRight} of ${total.clips} clips; in pattern on average ` +
        `${percent(total.inPattern, total.clips)}, ` +
        `${percent(total.flightsOnly, total.flightsOnlyClips)} over the ` +
        `${total.flightsOnlyClips} patterns that are all flights`,
    )
    const widths = rows[0].map((_, c) => Math.max(...rows.map((row) => (row[c] ?? '').length)))
    console.log(
      rows.map((row) => row.map((cell, c) => cell.padEnd(widths[c])).join('  ')).join('\n'),
    )
  },
)
