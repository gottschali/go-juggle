// Pure logic for building the siteswap ladder diagram dataset.
// No React/DOM/D3 dependencies — importable in tests or non-browser contexts.
//
// Supports vanilla siteswap notation (digits 0-9, letters a-z for heights ≥ 10).
// Passing-pattern and multiplex notation are not yet handled.

export interface DiagramNode {
  id: number;
  name: number;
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

function parseThrowHeight(char: string): number {
  const n = parseInt(char, 36);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Build the node/link dataset for a ladder diagram of a vanilla siteswap.
 *
 * Each beat maps to one node per juggler. Each non-zero throw creates an arc
 * (link) from the source beat to `beat + throwHeight`. Color tracks ball
 * identity across beats so arcs belonging to the same prop share a colour.
 */
export function buildJugglingGraph(sequence: string): JugglingGraphData {
  const chars = sequence.split("").filter((c) => /[0-9a-z]/i.test(c));
  const period = chars.length;

  if (period === 0) {
    return { dataset: { nodes: [], links: [] }, numJuggler: 1, beats: NUM_NODES };
  }

  const heights = chars.map(parseThrowHeight);
  const numJuggler = 1;

  const dataset: DiagramDataset = { nodes: [], links: [] };

  // color[beat] tracks which ball/prop lands at that beat. Initialized so each
  // starting position in the period has a distinct colour; sparse-filled forward
  // as throws propagate ball identity.
  const color: number[] = Array.from({ length: period }, (_, i) => i);

  for (let beat = 0; beat < NUM_NODES; beat++) {
    const h = heights[beat % period];
    const target = beat + h;

    if (h > 0) {
      color[target] = color[beat] ?? 0;
    }

    if (h > 0 && target < NUM_NODES) {
      dataset.links.push({
        source: beat + NUM_NODES * 0,
        target: target + NUM_NODES * 0,
        value: chars[beat % period],
        color: color[beat] ?? 0,
      });
    }

    for (let nj = 0; nj < numJuggler; nj++) {
      dataset.nodes.push({
        id: NUM_NODES * nj + beat,
        juggler: nj,
        name: ((beat + 1) % period) + 1,
        color: color[beat] ?? 0,
      });
    }
  }

  return { dataset, numJuggler, beats: NUM_NODES };
}
