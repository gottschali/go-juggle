import { describe, expect, test } from 'vitest'
import { RunSegmenter, type SegmentEvent } from './segmenter'

const STEP = 0.1

/** Feed a string of answers, '#' above the threshold and '.' below, one per STEP. */
function run(answers: string, flush = false): SegmentEvent[] {
  const segmenter = new RunSegmenter(STEP, {
    threshold: 0.5,
    onOutputs: 3,
    offOutputs: 5,
    minRunSec: 1,
  })
  const events = [...answers].flatMap((c, i) => segmenter.update(c === '#' ? 0.9 : 0.1, i * STEP))
  return flush ? [...events, ...segmenter.flush()] : events
}

describe('RunSegmenter', () => {
  test('starts a run after three answers in a row, dated back to the first', () => {
    const events = run('..###')
    expect(events).toHaveLength(1)
    expect(events[0].type).toBe('runStarted')
    // The first '#' is the answer for 0.2 s; it speaks for the step around it.
    expect(events[0].start).toBeCloseTo(0.15)
  })

  test('one or two stray answers start nothing', () => {
    expect(run('..#...##....')).toEqual([])
  })

  test('ends a run after five answers below, dated back to the first of them', () => {
    const events = run('####################.....')
    expect(events.map((e) => e.type)).toEqual(['runStarted', 'runEnded'])
    const ended = events[1] as Extract<SegmentEvent, { type: 'runEnded' }>
    expect(ended.start).toBeCloseTo(-0.05)
    expect(ended.end).toBeCloseTo(1.95)
  })

  test('a short dip does not cut a run in two', () => {
    const events = run('##########....##########.....')
    expect(events.map((e) => e.type)).toEqual(['runStarted', 'runEnded'])
  })

  test('a pause splits two runs', () => {
    const events = run('###############.....###############.....')
    expect(events.map((e) => e.type)).toEqual(['runStarted', 'runEnded', 'runStarted', 'runEnded'])
  })

  test('discards a run shorter than the minimum', () => {
    const events = run('#####.....')
    expect(events.map((e) => e.type)).toEqual(['runStarted', 'runDiscarded'])
  })

  test('flush closes the run in progress at its last answer above the threshold', () => {
    const events = run('###############..', true)
    const ended = events[1] as Extract<SegmentEvent, { type: 'runEnded' }>
    expect(ended.type).toBe('runEnded')
    expect(ended.end).toBeCloseTo(1.45)
  })

  test('reports the run in progress', () => {
    const segmenter = new RunSegmenter(STEP, { onOutputs: 3 })
    expect(segmenter.runStart).toBeNull()
    for (let i = 0; i < 5; i++) segmenter.update(0.9, i * STEP)
    expect(segmenter.runStart).toBeCloseTo(-0.05)
  })
})
