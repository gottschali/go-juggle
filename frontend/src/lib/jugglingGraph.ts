// Pure logic for building the siteswap ladder diagram dataset.
// No React/DOM/D3 dependencies - importable in tests or non-browser contexts.
//
// Supports vanilla siteswap notation (digits 0-9, letters a-z for heights ≥ 10).
// Passing-pattern and multiplex notation are not yet handled.

import { parseVanillaThrows } from './siteswapNotation';

export type DiagramMode = 'single' | 'ladder';

export interface DiagramNode {
  id: number;
  juggler: number;
  color: number;
}

export interface DiagramLink {
  source: number;
  target: number;
  value: string;
  color: number;
}

export interface DiagramDataset {
  nodes: DiagramNode[];
  links: DiagramLink[];
}

export interface JugglingGraphData {
  dataset: DiagramDataset;
  numJuggler: number;
  beats: number;
}

// How many virtual beats to render in the diagram.
const NUM_NODES = 50;

/** Strips non-notation characters, then parses the remainder as vanilla throw heights. */
export function parseSequenceThrows(sequence: string): number[] {
  const chars = sequence.split('').filter((c) => /[0-9a-z]/i.test(c));
  return parseVanillaThrows(chars.join('')) ?? [];
}

/**
 * Assigns each of `numBeats` beats the identity (0..numBalls-1) of the prop
 * thrown at that beat.
 *
 * A naive forward simulation that seeds beats [0, numBalls) with fresh ids
 * breaks whenever numBalls > period: beat `numBalls - 1` is past the first
 * period, so an earlier beat's throw lands on it and overwrites its seeded id
 * before it's ever used as a source (e.g. 741: 4 balls, period 3 - beat 3's
 * seeded id 3 is clobbered by beat 2's throw before beat 3 is read).
 *
 * Instead, run a warm-up of whole periods (long enough that every beat's
 * throw source is itself in-window) minting a fresh synthetic id for any beat
 * reached with none yet, then only report beats after the warm-up - by then
 * no more synthetic ids are minted, so every real ball has a single stable id.
 */
export function propColorsOf(heights: number[], numBeats: number): number[] {
  const period = heights.length;
  if (period === 0) return [];
  const totalHeight = heights.reduce((s, h) => s + h, 0);
  const numBalls = Math.max(1, Math.round(totalHeight / period));
  const maxHeight = Math.max(0, ...heights);
  const warmup = Math.ceil(maxHeight / period) * period;
  const total = warmup + numBeats;

  const raw: number[] = [];
  let nextSynthetic = 0;
  for (let beat = 0; beat < total; beat++) {
    if (raw[beat] === undefined) raw[beat] = nextSynthetic++;
    const h = heights[beat % period];
    const target = beat + h;
    if (h > 0 && target < total) raw[target] = raw[beat];
  }

  const remap = new Map<number, number>();
  const colors: number[] = [];
  for (let beat = warmup; beat < total; beat++) {
    const id = raw[beat];
    if (!remap.has(id)) remap.set(id, remap.size % numBalls);
    colors.push(remap.get(id)!);
  }
  return colors;
}

/**
 * Build the node/link dataset for a siteswap ladder diagram.
 *
 * mode='single' - one horizontal timeline (original behaviour).
 * mode='ladder' - two timelines (right hand, left hand), throws alternate
 *   hands as in standard ladder notation: even beats are right hand, odd are
 *   left hand; a throw of odd height crosses, even height stays on the same hand.
 *
 * Color tracks ball identity: `color[beat]` is the ball index currently at
 * that beat, from propColorsOf.
 */
export function buildJugglingGraph(
  sequence: string,
  mode: DiagramMode = 'ladder',
): JugglingGraphData {
  const heights = parseSequenceThrows(sequence);
  const period = heights.length;

  if (period === 0) {
    return { dataset: { nodes: [], links: [] }, numJuggler: mode === 'ladder' ? 2 : 1, beats: NUM_NODES };
  }

  const chars = sequence.split('').filter((c) => /[0-9a-z]/i.test(c));
  const numJuggler = mode === 'ladder' ? 2 : 1;

  const dataset: DiagramDataset = { nodes: [], links: [] };
  const color = propColorsOf(heights, NUM_NODES);

  for (let beat = 0; beat < NUM_NODES; beat++) {
    const h = heights[beat % period];
    const target = beat + h;

    const sourceLine = mode === 'ladder' ? beat % 2 : 0;
    const targetLine = mode === 'ladder' ? target % 2 : 0;

    if (h > 0 && target < NUM_NODES) {
      dataset.links.push({
        source: beat + NUM_NODES * sourceLine,
        target: target + NUM_NODES * targetLine,
        value: chars[beat % period],
        color: color[beat] ?? 0,
      });
    }

    for (let line = 0; line < numJuggler; line++) {
      if (mode === 'ladder' && line !== sourceLine) continue;
      dataset.nodes.push({
        id: NUM_NODES * line + beat,
        juggler: line,
        color: color[beat] ?? 0,
      });
    }
  }

  return { dataset, numJuggler, beats: NUM_NODES };
}
