// The algorithms the graph app can run on the state graph it draws, what each
// needs as input, and how a result is drawn. To add an algorithm: an entry in
// GRAPH_ALGORITHMS, its case in runGraphAlgorithm and canRun, and its options
// in GraphAlgorithmPanel.

import {
  fetchGraphEdgeCover,
  fetchGraphRandomWalk,
  fetchGraphTransition,
  type GraphWalk,
} from '../api/siteswap'
import type { StateGraphData } from './siteswapStateGraph'

export const GRAPH_ALGORITHMS = [
  {
    value: 'edge-cover',
    label: 'Shortest walk through every transition',
    description: 'Takes every throw of the graph at least once, repeating as few as it can.',
  },
  {
    value: 'transition',
    label: 'Shortest transition',
    description: 'Joins states or patterns into one siteswap with the fewest throws between them.',
  },
  {
    value: 'random-walk',
    label: 'Random walk',
    description:
      'Takes a random throw at every step. A closed walk comes back to its start and is a random siteswap, any such walk as likely as any other.',
  },
] as const

/** The most steps a random walk takes. */
export const MAX_RANDOM_WALK_STEPS = 200

export type GraphAlgorithmId = (typeof GRAPH_ALGORITHMS)[number]['value']

export function isGraphAlgorithmId(value: string | null): value is GraphAlgorithmId {
  return GRAPH_ALGORITHMS.some((a) => a.value === value)
}

export interface GraphAlgorithmOptions {
  algorithm: GraphAlgorithmId | null
  /**
   * Rather than a closed walk: an edge cover starts and ends anywhere, a
   * transition goes one way, from the first state or pattern to the last.
   */
  open: boolean
  /** Edge cover: where a closed walk starts; random walk: where it starts; empty for the ground state. */
  start: string
  /** Random walk: how many throws it takes. */
  steps: number
  /** Closed random walk: no length, it goes on until it is back at the start. */
  untilBack: boolean
  /** Transition: what it joins. */
  source: 'states' | 'patterns'
  states: string[]
  patterns: string[]
}

export const DEFAULT_GRAPH_ALGORITHM_OPTIONS: GraphAlgorithmOptions = {
  algorithm: null,
  open: false,
  start: '',
  steps: 8,
  untilBack: false,
  source: 'states',
  states: [],
  patterns: [],
}

/** Whether the options say enough to run the algorithm. */
export function canRun(options: GraphAlgorithmOptions): boolean {
  switch (options.algorithm) {
    case 'edge-cover':
      return true
    case 'random-walk':
      return (
        (options.untilBack && !options.open) ||
        (Number.isInteger(options.steps) &&
          options.steps >= 1 &&
          options.steps <= MAX_RANDOM_WALK_STEPS)
      )
    case 'transition':
      return options.source === 'states' ? options.states.length > 0 : options.patterns.length > 0
    default:
      return false
  }
}

/** Runs the chosen algorithm on the graph as drawn. */
export function runGraphAlgorithm(
  options: GraphAlgorithmOptions,
  graph: StateGraphData,
): Promise<GraphWalk> {
  switch (options.algorithm) {
    case 'edge-cover':
      return fetchGraphEdgeCover(graph, options.open, options.open ? '' : options.start)
    case 'random-walk':
      return fetchGraphRandomWalk(
        graph,
        options.untilBack && !options.open ? 0 : options.steps,
        options.open,
        options.start,
      )
    case 'transition':
      return options.source === 'states'
        ? fetchGraphTransition(graph, options.states, [], options.open)
        : fetchGraphTransition(graph, [], options.patterns, options.open)
    default:
      return Promise.reject(new Error('No algorithm chosen'))
  }
}

/** Whether clicking a state in the graph sets an option of this algorithm. */
export function picksStates(options: GraphAlgorithmOptions): boolean {
  return options.algorithm === 'edge-cover'
    ? !options.open
    : options.algorithm === 'random-walk' ||
        (options.algorithm === 'transition' && options.source === 'states')
}

/** The options after clicking a state in the graph: picks it, or drops it again. */
export function pickState(options: GraphAlgorithmOptions, id: string): GraphAlgorithmOptions {
  if (options.algorithm === 'edge-cover' || options.algorithm === 'random-walk') {
    return { ...options, start: options.start === id ? '' : id }
  }
  return {
    ...options,
    states: options.states.includes(id)
      ? options.states.filter((s) => s !== id)
      : [...options.states, id],
  }
}

/** The options without any state the graph no longer has, as after changing its height. */
export function keepStatesIn(
  options: GraphAlgorithmOptions,
  graph: StateGraphData | undefined,
): GraphAlgorithmOptions {
  if (!graph) return options
  const ids = new Set(graph.nodes.map((n) => n.id))
  return {
    ...options,
    start: ids.has(options.start) ? options.start : '',
    states: options.states.filter((s) => ids.has(s)),
  }
}

export interface GraphWalkOverlay {
  /** The edges to point out. */
  highlightEdges: string[]
  /** What else the walk went through, drawn dimly. */
  visited: { states: string[]; edges: string[] }
}

/**
 * How a walk is drawn. It passes through all of an edge cover's graph, so
 * there the point is the transitions it has to take more than once; any other
 * walk is pointed out whole.
 *
 * With `steps` fewer than the walk has, only that much of it has been taken
 * (see useWalkPlayback): the way so far is drawn dimly and the last throw
 * stands out.
 */
export function walkOverlay(
  walk: GraphWalk,
  graph: StateGraphData,
  steps = walk.walk.length - 1,
): GraphWalkOverlay {
  if (steps < walk.walk.length - 1) return partialOverlay(walk, graph, steps)
  const taken = stepCounts(walk.walk)
  const walked = graph.edges.filter((e) => taken.has(`${e.source}\n${e.target}`))
  const repeatsAreTheNews = walk.repeated > 0 && walked.length === graph.edges.length
  const highlighted = repeatsAreTheNews
    ? walked.filter((e) => (taken.get(`${e.source}\n${e.target}`) ?? 0) > 1)
    : walked
  return {
    highlightEdges: highlighted.map((e) => e.id),
    visited: { states: [...new Set(walk.walk)], edges: walked.map((e) => e.id) },
  }
}

function stepCounts(states: string[]): Map<string, number> {
  const steps = new Map<string, number>()
  for (let i = 1; i < states.length; i++) {
    const key = `${states[i - 1]}\n${states[i]}`
    steps.set(key, (steps.get(key) ?? 0) + 1)
  }
  return steps
}

function partialOverlay(walk: GraphWalk, graph: StateGraphData, steps: number): GraphWalkOverlay {
  const soFar = walk.walk.slice(0, Math.max(steps, 0) + 1)
  const taken = stepCounts(soFar)
  const last = steps > 0 ? `${soFar[steps - 1]}\n${soFar[steps]}` : ''
  const walked = graph.edges.filter((e) => taken.has(`${e.source}\n${e.target}`))
  return {
    highlightEdges: walked.filter((e) => `${e.source}\n${e.target}` === last).map((e) => e.id),
    visited: { states: [...new Set(soFar)], edges: walked.map((e) => e.id) },
  }
}

/** The states to mark in the graph: those the options picked, or where each pattern is joined. */
export function markedStates(options: GraphAlgorithmOptions, walk?: GraphWalk): string[] {
  if (options.algorithm === 'edge-cover') {
    if (walk && !options.open) return [walk.walk[0]]
    return options.start && !options.open ? [options.start] : []
  }
  if (options.algorithm === 'random-walk') {
    return walk ? [walk.walk[0]] : options.start ? [options.start] : []
  }
  if (options.algorithm !== 'transition') return []
  if (options.source === 'states') return options.states
  return (walk?.parts ?? []).filter((p) => p.kind === 'pattern').map((p) => walk!.walk[p.start])
}
