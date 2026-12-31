import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { it } from 'vitest'
import { findRuns, type JugglingRun, type PoseFrame } from '../src'
import labels from '../../../tools/audio-model/labels.json'

// A benchmark, not a test: the run finder on the videos whose runs are
// labelled (tools/audio-model/labels.json). It runs only with BENCH set, to
// the directory of the dumps or to 1 for ~/Videos/Juggling/bench:
//
//   pnpm run bench:runs
//
// A dump is what the browser read from a video, its movement and the faces;
// bench/collect.mjs says how to make one.

const dir =
  process.env.BENCH && process.env.BENCH !== '1'
    ? process.env.BENCH
    : join(homedir(), 'Videos/Juggling/bench')

/**
 * Labelled runs shorter than this do not count, found or not, seconds: a
 * few throws between two pauses are nothing anybody opens a video for.
 */
const SHORT_SEC = Number(process.env.SHORT) || 2

type Span = [number, number]
interface Dump {
  duration: number
  width: number
  height: number
  frames: { t: number; top: number[]; changed: number }[]
  faces: PoseFrame[]
}

/** The videos labelled by hand, run by run, outdoors apart: another place altogether. */
const OUTDOORS = 'videos/long/20260719_183514.mp4'
const groupOf = (key: string): string => {
  if (key === OUTDOORS) return 'by hand, outdoors'
  if (key.startsWith('videos/long/')) return 'by hand, indoors'
  // Labelled from movement in the video, so its edges say nothing about this.
  if (key === 'videos/20261003_151423.mp4') return 'by movement'
  return 'one run each'
}

const overlap = (a: Span, b: Span): number =>
  Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]))
/** Whether two runs are the same juggling: they share half of the shorter one. */
const same = (a: Span, b: Span): boolean =>
  overlap(a, b) >= 0.5 * Math.min(a[1] - a[0], b[1] - b[0])

interface Score {
  runs: number
  found: number
  /** Labelled runs found as one run of their own. */
  clean: number
  missed: number
  /** Labelled runs that came out in one with the run before them. */
  merged: number
  /** Extra pieces a labelled run came out in. */
  split: number
  /** Found where the labels say nobody juggles. */
  false: number
  starts: number[]
  ends: number[]
}

const nothing = (): Score => ({
  runs: 0,
  found: 0,
  clean: 0,
  missed: 0,
  merged: 0,
  split: 0,
  false: 0,
  starts: [],
  ends: [],
})

function score(found: JugglingRun[], labelled: Span[], idle: Span[]): Score {
  const short = labelled.filter((run) => run[1] - run[0] < SHORT_SEC)
  const juggling = labelled.filter((run) => run[1] - run[0] >= SHORT_SEC)
  const holds = (s: Span, runs: Span[]) => runs.filter((run) => same(s, run))
  // One that holds nothing but short runs is neither right nor wrong.
  const spans = found
    .map((run): Span => [run.start, run.end])
    .filter((s) => holds(s, juggling).length > 0 || holds(s, short).length === 0)
  const heldBy = spans.map((s) => holds(s, juggling))
  const result = nothing()
  result.runs = juggling.length
  result.found = spans.length
  for (const run of juggling) {
    const by = spans.flatMap((s, k) => (same(s, run) ? [k] : []))
    if (by.length === 0) result.missed++
    else if (by.length > 1) result.split += by.length - 1
    else if (heldBy[by[0]].length === 1) result.clean++
  }
  spans.forEach((s, k) => {
    const held = heldBy[k]
    if (held.length === 0) {
      const inIdle = idle.reduce((sum, span) => sum + overlap(s, span), 0)
      if (inIdle > 0.5 * (s[1] - s[0])) result.false++
      return
    }
    result.merged += held.length - 1
    // Only the edges a found run shares with a labelled one: not where it was split.
    const first = held[0]
    const last = held[held.length - 1]
    if (spans.every((other, j) => j >= k || !same(other, first)))
      result.starts.push(s[0] - first[0])
    if (spans.every((other, j) => j <= k || !same(other, last))) result.ends.push(s[1] - last[1])
  })
  return result
}

const add = (a: Score, b: Score): Score => ({
  runs: a.runs + b.runs,
  found: a.found + b.found,
  clean: a.clean + b.clean,
  missed: a.missed + b.missed,
  merged: a.merged + b.merged,
  split: a.split + b.split,
  false: a.false + b.false,
  starts: [...a.starts, ...b.starts],
  ends: [...a.ends, ...b.ends],
})

const at = (sorted: number[], share: number): number =>
  sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))]
/** The middle error, and how large nine of ten stay. */
function spread(errors: number[]): string {
  if (errors.length === 0) return ''
  const middle = at(
    [...errors].sort((a, b) => a - b),
    0.5,
  )
  const most = at(
    errors.map(Math.abs).sort((a, b) => a - b),
    0.9,
  )
  return `${middle >= 0 ? '+' : ''}${middle.toFixed(2)} (${most.toFixed(2)})`
}

const row = (name: string, s: Score): string[] => [
  name,
  ...[s.runs, s.found, s.clean, s.missed, s.merged, s.split, s.false].map(String),
  spread(s.starts),
  spread(s.ends),
]

it.skipIf(!process.env.BENCH)('finds the labelled runs', { timeout: 600_000 }, () => {
  const rows: string[][] = []
  const totals = new Map<string, Score>()
  const files = Object.entries(labels.files as unknown as Record<string, Record<string, Span[]>>)
  for (const [key, { juggling, idle = [] }] of files) {
    if (!key.startsWith('videos/')) continue
    const name = basename(key, '.mp4')
    const file = join(dir, `${name}.motion.json`)
    if (!existsSync(file)) {
      rows.push([name, 'no dump'])
      continue
    }
    const dump = JSON.parse(readFileSync(file, 'utf8')) as Dump
    const frames = dump.frames.map((frame) => ({ ...frame, top: Uint16Array.from(frame.top) }))
    const s = score(findRuns(frames, dump.faces), juggling, idle)
    const group = groupOf(key)
    totals.set(group, add(totals.get(group) ?? nothing(), s))
    if (group !== 'one run each' || s.clean !== 1 || s.false > 0) rows.push(row(name, s))
  }
  rows.push([])
  for (const [group, s] of totals) rows.push(row(group, s))
  const head =
    'video,runs,found,clean,missed,merged,split,false,start: middle (90%),end: middle (90%)'
  rows.unshift(head.split(','))
  const widths = rows[0].map((_, c) => Math.max(...rows.map((cells) => (cells[c] ?? '').length)))
  console.log(
    `Labelled runs under ${SHORT_SEC} s do not count (SHORT=3 for another length). ` +
      'Of the videos with one run, only those not found cleanly are listed.\n' +
      rows.map((cells) => cells.map((cell, c) => cell.padEnd(widths[c])).join('  ')).join('\n'),
  )
})
