// Pure logic for building the siteswap ladder diagram dataset.
// No React/DOM/D3 dependencies — importable in tests or non-browser contexts.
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
 * Build the node/link dataset for a siteswap ladder diagram.
 *
 * mode='single' — one horizontal timeline (original behaviour).
 * mode='ladder' — two timelines (right hand, left hand), throws alternate
 *   hands as in standard ladder notation: even beats are right hand, odd are
 *   left hand; a throw of odd height crosses, even height stays on the same hand.
 *
 * Color tracks ball identity: `color[beat]` is the ball index currently at that
 * beat. Initialized for the first `numBalls` beats so single-period sequences
 * like "9" or "5" correctly distinguish all balls.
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
  const totalHeight = heights.reduce((s, h) => s + h, 0);
  const numBalls = Math.max(1, Math.round(totalHeight / period));
  const numJuggler = mode === 'ladder' ? 2 : 1;

  const dataset: DiagramDataset = { nodes: [], links: [] };

  // color[beat] tracks which ball/prop is at that beat. Initialized for the
  // first numBalls beats (the canonical ground state) so all balls get a
  // distinct colour even when period < numBalls (e.g. "9", "5").
  const color: number[] = Array.from({ length: numBalls }, (_, i) => i);

  for (let beat = 0; beat < NUM_NODES; beat++) {
    const h = heights[beat % period];
    const target = beat + h;

    const sourceLine = mode === 'ladder' ? beat % 2 : 0;
    const targetLine = mode === 'ladder' ? target % 2 : 0;

    if (h > 0) {
      color[target] = color[beat] ?? 0;
    }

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
