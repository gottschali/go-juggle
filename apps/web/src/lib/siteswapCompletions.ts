import i18next from 'i18next'
import { fetchCompletions, type CompleteParams } from '../api/siteswap'
import type { SiteswapInfo } from '../api/types'
import type { PatternFeature } from './patternFeatures'
import { walkPattern, type StateGraphData } from './siteswapStateGraph'

/**
 * What a pattern field takes, in the generator's terms (CompleteParams).
 * Suggestions keep to it; a missing field is free. Plain async notation is
 * always taken.
 */
export interface SiteswapConstraints extends CompleteParams {
  /** The notation beyond plain async: the app's, or all, when missing. */
  supports?: readonly PatternFeature[]
  /**
   * A last check of each suggestion, for what the numbers can't say: that
   * a graph has the pattern, or a transformation takes it.
   */
  accepts?: (pattern: string) => boolean | Promise<boolean>
}

/**
 * A field for patterns of a state graph: its props, up to its height, that
 * trace a closed walk in the graph as drawn (throws left out stay out).
 */
export function inStateGraph(
  props: number,
  height: number,
  graph: StateGraphData | null | undefined,
): SiteswapConstraints {
  return {
    // An emptied field reads as 0, and constrains nothing.
    ...(Number.isInteger(props) && props > 0 ? { props } : {}),
    ...(Number.isInteger(height) && height > 0 ? { height: `-${height}` } : {}),
    accepts: (pattern) => !graph || walkPattern(pattern, graph) !== null,
  }
}

/** A range in the generator's terms, 3-5, -5, 3- or 3, as its bounds. */
function bounds(range: string | undefined): [number, number] | undefined {
  const match = /^\s*(\d*)\s*(-?)\s*(\d*)\s*$/.exec(range ?? '')
  if (!match || (!match[1] && !match[3])) return undefined
  const low = match[1] ? Number(match[1]) : 0
  const high = match[3] ? Number(match[3]) : match[2] ? Infinity : low
  return [low, high]
}

/**
 * How a valid pattern goes against the field's constraints, one sentence
 * each; none when it keeps to them. The last check (`accepts`) is the
 * field's own to report.
 */
export function constraintIssues(info: SiteswapInfo, constraints: SiteswapConstraints): string[] {
  const t = i18next.t
  const issues: string[] = []
  const { props, period, max_height: maxHeight, multiplex } = info
  if (constraints.props !== undefined && props !== undefined && props !== constraints.props) {
    issues.push(t('siteswap.input.issueProps', { props, wanted: constraints.props }))
  }
  const height = bounds(constraints.height)
  if (height && maxHeight !== undefined && maxHeight > height[1]) {
    issues.push(t('siteswap.input.issueHeight', { height: maxHeight, wanted: height[1] }))
  }
  const periods = bounds(constraints.period)
  if (period !== undefined) {
    const { periodMultipleOf: multipleOf, periodCoprimeWith: coprimeWith } = constraints
    const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
    if (periods && (period < periods[0] || period > periods[1])) {
      issues.push(t('siteswap.input.issuePeriod', { period, wanted: constraints.period }))
    } else if (multipleOf && period % multipleOf !== 0) {
      issues.push(t('siteswap.input.issuePeriodMultiple', { period, multipleOf }))
    } else if (coprimeWith && gcd(period, coprimeWith) !== 1) {
      issues.push(t('siteswap.input.issuePeriodCoprime', { period, coprimeWith }))
    }
  }
  if (constraints.multiplex !== undefined && (multiplex ?? 0) > constraints.multiplex) {
    issues.push(t('siteswap.input.issueMultiplex', { multiplex, wanted: constraints.multiplex }))
  }
  return issues
}

/** Skip optional editing assistance for long text, including bulk paste. */
export const maxAssistedPatternLength = 256

const maxCandidates = 128
const maxMatches = 4
const defaultMultiplex = 3

/** The notation a prefix is written in, as far as completing it goes. */
function notationOf(prefix: string): PatternFeature[] {
  const features: PatternFeature[] = []
  if (prefix.includes('(')) features.push('sync')
  if (prefix.includes('[')) features.push('multiplex')
  if (prefix.includes('<')) features.push('passing')
  return features
}

// Only the fields of CompleteParams are sent on.
function completeParams(
  constraints: SiteswapConstraints,
  supports: readonly PatternFeature[],
): CompleteParams {
  return {
    ...constraints,
    multiplex: supports.includes('multiplex') ? (constraints.multiplex ?? defaultMultiplex) : 1,
    // Leave room for the last check to turn some down.
    limit: constraints.limit ?? (constraints.accepts ? 64 : 16),
  }
}

/** What a field suggests for what was typed. */
export interface SiteswapCompletions {
  patterns: readonly string[]
  /** What was typed is a pattern already: the suggestions go on from it. */
  complete: boolean
}

const noCompletions: SiteswapCompletions = { patterns: [], complete: false }

/**
 * Valid patterns that begin with what was typed and keep to the field's
 * constraints, best first: none for notation the field doesn't take.
 */
export async function completeSiteswap(
  prefix: string,
  constraints: SiteswapConstraints,
  supports: readonly PatternFeature[],
): Promise<SiteswapCompletions> {
  if (!prefix.trim() || prefix.length > maxAssistedPatternLength) return noCompletions
  if (notationOf(prefix).some((feature) => !supports.includes(feature))) return noCompletions
  const found = await fetchCompletions(prefix, completeParams(constraints, supports))
  const { accepts } = constraints
  if (!accepts) return found
  const kept = await Promise.all(found.patterns.map((pattern) => accepts(pattern)))
  return { ...found, patterns: found.patterns.filter((_, i) => kept[i]) }
}

/**
 * Keep work on the input thread bounded: the candidates that go on past
 * what was typed, at most a few.
 */
export function matchingCompletions(prefix: string, candidates: readonly string[]) {
  const matches: string[] = []
  if (!prefix || prefix.length > maxAssistedPatternLength || candidates.length > maxCandidates) {
    return matches
  }
  for (const pattern of candidates) {
    if (pattern.length > maxAssistedPatternLength || matches.includes(pattern)) continue
    if (pattern.length > prefix.length && pattern.startsWith(prefix)) {
      matches.push(pattern)
      if (matches.length === maxMatches) break
    }
  }
  return matches
}
