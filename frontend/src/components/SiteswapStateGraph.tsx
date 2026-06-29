import { useEffect, useMemo, useRef, useState } from 'react'
import * as d3 from 'd3'
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Code,
  Group,
  Paper,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { EraserIcon } from '@phosphor-icons/react/dist/icons/Eraser'
import {
  buildPatternOverlay,
  computeStateGraph,
  derivePattern,
  type StateGraphData,
  type StateGraphResult,
} from '../lib/siteswapStateGraph'
import { throwToChar } from '../lib/siteswapNotation'
import { getLayout } from '../graph/layouts/registry'
import type { LayoutId, SimLink, SimNode } from '../graph/layouts/types'
import { SiteswapLink } from './SiteswapLink'
import classes from './SiteswapStateGraph.module.css'

export interface SiteswapStateGraphProps {
  balls: number
  height: number
  /**
   * When set, highlight the edges of this siteswap pattern and make the
   * graph read-only (no interactive selection).
   */
  patternView?: string
  /**
   * Only show the states visited by `patternView`. Requires `patternView`.
   */
  condensed?: boolean
  /** Throw heights to hide from the graph (client-side filter). */
  excludeHeights?: number[]
  /**
   * Pre-computed graph data from the API. When provided, skips client-side
   * enumeration (needed for multiplex graphs).
   */
  data?: StateGraphData
  onPatternSelect?: (pattern: string) => void
  /** Layout strategy for the interactive renderer. Defaults to 'force'. */
  layout?: LayoutId
}

const NODE_RADIUS = 20
const WIDTH = 640
const HEIGHT = 480
const BIDIRECTIONAL_CURVE = 30 // perpendicular offset for bidirectional arcs

const EDGE_COLORS = [
  'var(--mantine-color-blue-5)',
  'var(--mantine-color-yellow-5)',
  'var(--mantine-color-cyan-5)',
  'var(--mantine-color-green-5)',
  'var(--mantine-color-orange-5)',
  'var(--mantine-color-red-5)',
  'var(--mantine-color-grape-5)',
  'var(--mantine-color-pink-5)',
]

function edgeColor(label: number): string {
  return EDGE_COLORS[Math.abs(label) % EDGE_COLORS.length]
}

// ── Path helpers ─────────────────────────────────────────────────────────────

function selfLoopPath(x: number, y: number): { d: string; labelX: number; labelY: number } {
  const r = 22
  return {
    d: `M ${x - 6} ${y - NODE_RADIUS + 2} A ${r} ${r} 0 1 1 ${x + 6} ${y - NODE_RADIUS + 2}`,
    labelX: x,
    labelY: y - NODE_RADIUS - r * 1.8,
  }
}

/** Straight line from source to edge of target node. */
function straightPath(
  sx: number, sy: number,
  tx: number, ty: number,
): { d: string; labelX: number; labelY: number } {
  const dx = tx - sx
  const dy = ty - sy
  const len = Math.sqrt(dx * dx + dy * dy) || 1
  const ex = tx - (dx / len) * (NODE_RADIUS + 3)
  const ey = ty - (dy / len) * (NODE_RADIUS + 3)
  return {
    d: `M ${sx} ${sy} L ${ex} ${ey}`,
    labelX: (sx + ex) / 2,
    labelY: (sy + ey) / 2 - 8,
  }
}

/** Quadratic bezier arc (for bidirectional pairs). */
function curvePath(
  sx: number, sy: number,
  tx: number, ty: number,
  perpOffset: number,
): { d: string; labelX: number; labelY: number } {
  const dx = tx - sx
  const dy = ty - sy
  const len = Math.sqrt(dx * dx + dy * dy) || 1
  const cpx = (sx + tx) / 2 + (-dy / len) * perpOffset
  const cpy = (sy + ty) / 2 + (dx / len) * perpOffset
  // Shorten endpoint along tangent at t=1
  const tdx = tx - cpx
  const tdy = ty - cpy
  const tlen = Math.sqrt(tdx * tdx + tdy * tdy) || 1
  const ex = tx - (tdx / tlen) * (NODE_RADIUS + 3)
  const ey = ty - (tdy / tlen) * (NODE_RADIUS + 3)
  return {
    d: `M ${sx} ${sy} Q ${cpx} ${cpy} ${ex} ${ey}`,
    labelX: 0.25 * sx + 0.5 * cpx + 0.25 * tx,
    labelY: 0.25 * sy + 0.5 * cpy + 0.25 * ty,
  }
}

function edgePath(
  sx: number, sy: number,
  tx: number, ty: number,
  perpOffset: number,
  isSelfLoop: boolean,
) {
  if (isSelfLoop) return selfLoopPath(sx, sy)
  if (perpOffset === 0) return straightPath(sx, sy, tx, ty)
  return curvePath(sx, sy, tx, ty, perpOffset)
}

// ── D3 types ──────────────────────────────────────────────────────────────────

function nodeId(n: SimNode | string): string {
  return typeof n === 'string' ? n : n.id
}

// ── Selection state ───────────────────────────────────────────────────────────

interface SelectionSegment {
  keys: string[]       // ordered edge keys
  startSource: string
  currentTarget: string
}

// ── Component ────────────────────────────────────────────────────────────────

export function SiteswapStateGraph({
  balls,
  height,
  patternView,
  condensed,
  excludeHeights,
  data: externalData,
  onPatternSelect,
  layout = 'force',
}: SiteswapStateGraphProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [derivedPattern, setDerivedPattern] = useState<string | null>(null)
  const [segments, setSegments] = useState<SelectionSegment[]>([])
  const [activeSegIdx, setActiveSegIdx] = useState(-1)
  const [hasInteracted, setHasInteracted] = useState(false)

  // Refs for stable access inside D3 handlers (avoid stale closures)
  const segmentsRef = useRef<SelectionSegment[]>([])
  const activeSegIdxRef = useRef(-1)
  const linksRef = useRef<SimLink[]>([])
  const edgePathsRef = useRef<d3.Selection<SVGPathElement, SimLink, SVGGElement, unknown> | null>(null)
  const nodeElsRef = useRef<d3.Selection<SVGGElement, SimNode, SVGGElement, unknown> | null>(null)
  const onPatternSelectRef = useRef(onPatternSelect)
  onPatternSelectRef.current = onPatternSelect

  // Sync React state → D3 visual whenever selection changes (interactive mode only)
  useEffect(() => {
    if (!edgePathsRef.current || patternView) return
    applyInteractiveStyles(edgePathsRef.current, nodeElsRef.current, segments, activeSegIdx)
  }, [segments, activeSegIdx, patternView])

  const graphResult = useMemo((): StateGraphResult => {
    if (externalData) return { ok: true, data: externalData }
    return computeStateGraph(balls, height)
  }, [balls, height, externalData])

  const graphError = graphResult.ok ? null : graphResult.error

  // Nodes/edges to render, driven by a GraphOverlay (P0 highlight contract):
  // a condensed pattern view keeps only the states the pattern visits, and
  // excludeHeights drops edges client-side.
  const view = useMemo(() => {
    if (!graphResult.ok) return null
    const data = graphResult.data
    const overlay = patternView ? buildPatternOverlay(patternView, data) : null
    const path = overlay?.highlightPath ?? null
    const filterSet = condensed && path ? new Set(path.nodeIds) : null
    const nodes = filterSet ? data.nodes.filter((n) => filterSet.has(n.id)) : data.nodes
    const edges = (filterSet
      ? data.edges.filter((e) => filterSet.has(e.source) && filterSet.has(e.target))
      : data.edges
    ).filter((e) => !excludeHeights?.includes(e.meta!.height))
    return { nodes, edges, highlightKeys: path ? new Set(path.edgeIds) : null }
  }, [graphResult, patternView, condensed, excludeHeights])

  // ── Main D3 setup ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!svgRef.current) return

    // Reset interactive state
    segmentsRef.current = []
    activeSegIdxRef.current = -1
    edgePathsRef.current = null
    nodeElsRef.current = null
    setSegments([])
    setActiveSegIdx(-1)
    setDerivedPattern(null)

    if (!view) {
      d3.select(svgRef.current).selectAll('*').remove()
      return
    }
    const { nodes: rawNodes, edges: rawEdges, highlightKeys } = view

    // Pre-compute perpendicular offsets for bidirectional pairs.
    // Both directions of a pair use the SAME positive perpOffset value.
    // The perpendicular unit vector is derived from (dx, dy) of each edge,
    // which is reversed for the opposing edge — so the same +offset naturally
    // places the two arcs on opposite physical sides of the line.
    const pairSet = new Set(rawEdges.map((e) => `${e.source}>${e.target}`))
    const links: SimLink[] = rawEdges.map((e) => {
      const dl = e.label ?? throwToChar(e.meta!.height)
      const height = e.meta!.height
      if (e.meta!.isSelfLoop) return { source: e.source, target: e.target, height, displayLabel: dl, isSelfLoop: true, perpOffset: 0, edge: e }
      const isBidi = pairSet.has(`${e.target}>${e.source}`)
      const perpOffset = isBidi ? BIDIRECTIONAL_CURVE : 0
      return { source: e.source, target: e.target, height, displayLabel: dl, isSelfLoop: false, perpOffset, edge: e }
    })
    linksRef.current = links

    const nodes: SimNode[] = rawNodes.map((n) => ({ id: n.id }))

    const svg = d3.select(svgRef.current)
    svg.selectAll('*').remove()
    svg.attr('viewBox', `0 0 ${WIDTH} ${HEIGHT}`).attr('width', '100%')

    const defs = svg.append('defs')
    defs.append('marker')
      .attr('id', 'arrowhead')
      .attr('viewBox', '0 0 10 10').attr('refX', 9).attr('refY', 5)
      .attr('markerWidth', 6).attr('markerHeight', 6).attr('orient', 'auto-start-reverse')
      .append('path').attr('d', 'M 0 0 L 10 5 L 0 10 z').attr('fill', 'context-stroke')

    const g = svg.append('g')
    svg.call(
      d3.zoom<SVGSVGElement, unknown>()
        .scaleExtent([0.3, 4])
        .on('zoom', (ev) => g.attr('transform', ev.transform)),
    )

    // ── Edges ──────────────────────────────────────────────────────────────
    const edgeEls = g.append('g')
      .selectAll<SVGGElement, SimLink>('g.edge')
      .data(links).join('g').attr('class', 'edge')

    edgeEls.append('path').attr('class', classes.hitArea)

    const edgePaths = edgeEls.append('path')
      .attr('class', classes.edgePath)
      .attr('stroke', (d) => edgeColor(d.height))
      .attr('stroke-width', 2)
      .attr('marker-end', 'url(#arrowhead)')
      .attr('pointer-events', 'none')

    edgePathsRef.current = edgePaths

    edgeEls.append('text')
      .attr('class', classes.edgeLabel)
      .attr('fill', (d) => edgeColor(d.height))
      .text((d) => d.displayLabel)

    // Apply initial pattern-view highlighting if needed
    if (patternView && highlightKeys) {
      applyPatternStyles(edgePaths, highlightKeys)
    }

    // ── Nodes ──────────────────────────────────────────────────────────────
    const nodeEls = g.append('g')
      .selectAll<SVGGElement, SimNode>('g.node')
      .data(nodes).join('g').attr('class', 'node')

    nodeEls.append('circle')
      .attr('r', NODE_RADIUS)
      .attr('fill', 'var(--mantine-color-body)')
      .attr('stroke', 'var(--mantine-color-gray-5)')
      .attr('stroke-width', 1.5)

    nodeEls.append('text').attr('class', classes.nodeLabel).text((d) => d.id)

    nodeElsRef.current = nodeEls

    // ── Interactive click handler (skip in patternView mode) ────────────────
    if (!patternView) {
      nodeEls.style('cursor', 'pointer')

      edgeEls.selectAll<SVGPathElement, SimLink>(`.${classes.hitArea}`)
        .on('click', (_ev, d) => {
          const key = d.edge.id
          const src = nodeId(d.source)
          const tgt = nodeId(d.target)
          const segs = segmentsRef.current

          // Is this the last step of an existing segment? → remove it
          for (let i = segs.length - 1; i >= 0; i--) {
            const seg = segs[i]
            if (seg.keys[seg.keys.length - 1] === key) {
              const newKeys = seg.keys.slice(0, -1)
              const prev = newKeys.length > 0
                ? linksRef.current.find((l) => l.edge.id === newKeys[newKeys.length - 1])
                : undefined
              const newTgt = prev ? nodeId(prev.target) : segs[i].startSource
              const updated = newKeys.length === 0
                ? segs.filter((_, j) => j !== i)
                : segs.map((s, j) => j === i ? { ...s, keys: newKeys, currentTarget: newTgt } : s)
              commitSegments(updated, Math.min(i, updated.length - 1))
              return
            }
          }

          // Does this edge continue an existing segment?
          for (let i = segs.length - 1; i >= 0; i--) {
            if (segs[i].currentTarget === src) {
              const next = segs.map((s, j) => j === i ? { ...s, keys: [...s.keys, key], currentTarget: tgt } : s)
              commitSegments(next, i)
              return
            }
          }

          // New disconnected segment
          commitSegments([...segs, { keys: [key], startSource: src, currentTarget: tgt }], segs.length)
        })

      nodeEls.on('click', (_ev, d) => {
        const segs = segmentsRef.current
        const activeIdx = activeSegIdxRef.current
        const activeSeg = activeIdx >= 0 ? segs[activeIdx] : null
        const currentPos = activeSeg?.currentTarget ?? null

        // Clicking the current position: deselect last step (or remove pending start)
        if (currentPos === d.id && activeSeg) {
          if (activeSeg.keys.length > 0) {
            const newKeys = activeSeg.keys.slice(0, -1)
            const updated = newKeys.length === 0
              ? segs.filter((_, j) => j !== activeIdx)
              : segs.map((s, j) => {
                  if (j !== activeIdx) return s
                  const prev = linksRef.current.find((l) => l.edge.id === newKeys[newKeys.length - 1])
                  return { ...s, keys: newKeys, currentTarget: prev ? nodeId(prev.target) : s.startSource }
                })
            commitSegments(updated, Math.min(activeIdx, updated.length - 1))
          } else {
            // Pending start: remove it
            const updated = segs.filter((_, j) => j !== activeIdx)
            commitSegments(updated, Math.min(activeIdx, updated.length - 1))
          }
          return
        }

        if (currentPos) {
          // Find edges from currentPos to d.id; pick lowest label
          const candidates = linksRef.current.filter(
            (l) => nodeId(l.source) === currentPos && nodeId(l.target) === d.id,
          )
          if (candidates.length > 0) {
            const best = candidates.reduce((a, b) => a.height <= b.height ? a : b)
            const key = best.edge.id
            const next = segs.map((s, j) =>
              j === activeIdx ? { ...s, keys: [...s.keys, key], currentTarget: d.id } : s,
            )
            commitSegments(next, activeIdx)
            return
          }
        }

        // No active segment or no direct edge: set/replace a pending start at this node
        const emptyIdx = segs.findIndex((s) => s.keys.length === 0)
        if (emptyIdx >= 0) {
          const updated = segs.map((s, i) =>
            i === emptyIdx ? { keys: [], startSource: d.id, currentTarget: d.id } : s,
          )
          commitSegments(updated, emptyIdx)
        } else {
          commitSegments([...segs, { keys: [], startSource: d.id, currentTarget: d.id }], segs.length)
        }
      })
    }

    // ── Render frame: position edges + nodes from current node x/y ───────────
    const nodeById = new Map(nodes.map((n) => [n.id, n]))
    function renderFrame() {
      edgeEls.each(function (d) {
        const s = nodeById.get(nodeId(d.source))
        const t = nodeById.get(nodeId(d.target))
        const sx = s?.x ?? 0, sy = s?.y ?? 0
        const tx = t?.x ?? 0, ty = t?.y ?? 0
        const { d: pd, labelX, labelY } = edgePath(sx, sy, tx, ty, d.perpOffset, d.isSelfLoop)
        d3.select(this).select(`.${classes.edgePath}`).attr('d', pd)
        d3.select(this).select(`.${classes.hitArea}`).attr('d', pd)
        d3.select(this).select(`.${classes.edgeLabel}`).attr('x', labelX).attr('y', labelY)
      })
      nodeEls.attr('transform', (d) => `translate(${d.x ?? 0},${d.y ?? 0})`)
    }

    // ── Layout: position the graph ───────────────────────────────────────────
    const strategy = getLayout(layout)
    let stopLayout = () => {}
    if (strategy.kind === 'simulation') {
      const handle = strategy.create(nodes, links, { width: WIDTH, height: HEIGHT })
      nodeEls.call(
        d3.drag<SVGGElement, SimNode>()
          .on('start', (ev, d) => { if (!ev.active) handle.simulation.alphaTarget(0.3).restart(); d.fx = d.x; d.fy = d.y })
          .on('drag', (ev, d) => { d.fx = ev.x; d.fy = ev.y })
          .on('end', (ev, d) => { if (!ev.active) handle.simulation.alphaTarget(0); d.fx = null; d.fy = null }),
      )
      handle.onTick(renderFrame)
      stopLayout = () => handle.stop()
    } else {
      const positions = strategy.compute({ nodes: rawNodes, edges: rawEdges }, { width: WIDTH, height: HEIGHT })
      for (const n of nodes) {
        const p = positions[n.id]
        if (p) { n.x = p.x; n.y = p.y }
      }
      renderFrame()
    }

    return () => { stopLayout(); svg.on('.zoom', null) }
  }, [view, patternView, layout])

  // ── Helpers ───────────────────────────────────────────────────────────────

  function commitSegments(segs: SelectionSegment[], activeIdx: number) {
    segmentsRef.current = segs
    activeSegIdxRef.current = activeIdx
    setSegments([...segs])
    setActiveSegIdx(activeIdx)
    if (segs.length > 0) setHasInteracted(true)

    // Derive pattern from any segment that closes a cycle
    for (const seg of segs) {
      if (seg.keys.length > 0 && seg.currentTarget === seg.startSource) {
        const selectedEdges = new Set(
          linksRef.current
            .filter((l) => seg.keys.includes(l.edge.id))
            .map((l) => l.edge),
        )
        const derived = derivePattern(selectedEdges)
        if (derived) {
          setDerivedPattern(derived)
          onPatternSelectRef.current?.(derived)
          return
        }
      }
    }
    setDerivedPattern(null)
    onPatternSelectRef.current?.('')
  }

  function eraseStep(segIdx: number, keyIdx: number) {
    const segs = segmentsRef.current
    const seg = segs[segIdx]
    const beforeKeys = seg.keys.slice(0, keyIdx)
    const afterKeys = seg.keys.slice(keyIdx + 1)
    const result: SelectionSegment[] = []
    for (let i = 0; i < segIdx; i++) result.push(segs[i])
    if (beforeKeys.length > 0) {
      const lastLink = linksRef.current.find((l) => l.edge.id === beforeKeys[beforeKeys.length - 1])
      result.push({ keys: beforeKeys, startSource: seg.startSource, currentTarget: lastLink ? nodeId(lastLink.target) : seg.startSource })
    }
    if (afterKeys.length > 0) {
      const removedLink = linksRef.current.find((l) => l.edge.id === seg.keys[keyIdx])
      const afterStart = removedLink ? nodeId(removedLink.target) : seg.currentTarget
      const lastAfterLink = linksRef.current.find((l) => l.edge.id === afterKeys[afterKeys.length - 1])
      result.push({ keys: afterKeys, startSource: afterStart, currentTarget: lastAfterLink ? nodeId(lastAfterLink.target) : afterStart })
    }
    for (let i = segIdx + 1; i < segs.length; i++) result.push(segs[i])
    commitSegments(result, Math.min(segIdx, result.length - 1))
  }

  function removeSegment(segIdx: number) {
    const updated = segmentsRef.current.filter((_, i) => i !== segIdx)
    commitSegments(updated, Math.min(segIdx, updated.length - 1))
  }

  // ── Render ────────────────────────────────────────────────────────────────

  const isPatternView = Boolean(patternView)

  return (
    <Stack gap="xs">
      {graphError ? (
        <Alert color="red" title="Cannot compute state graph">{graphError}</Alert>
      ) : null}

      <Box style={{
        border: '1px solid var(--mantine-color-default-border)',
        borderRadius: 'var(--mantine-radius-md)',
        overflow: 'hidden',
        background: 'var(--mantine-color-body)',
      }}>
        <svg ref={svgRef} style={{ display: 'block', width: '100%', height: HEIGHT }} />
      </Box>

      {view ? (
        <Text size="xs" c="dimmed">
          {view.nodes.length} states · {view.edges.length} transitions
        </Text>
      ) : null}

      {/* Interactive selection UI (hidden in patternView mode) */}
      {!isPatternView ? (
        <>
          {!hasInteracted ? (
            <Text size="sm" c="dimmed">
              Click edges to build a siteswap cycle. Drag nodes to rearrange.
            </Text>
          ) : segments.length === 0 ? null : (
            <Stack gap="xs">
              {segments.map((seg, segIdx) => {
                // Pending segment: no edges yet, just a chosen starting node
                if (seg.keys.length === 0) {
                  return (
                    <Paper key={segIdx} withBorder p="xs" radius="sm">
                      <Group gap={4} align="center">
                        <Text size="xs" c="dimmed">starting at</Text>
                        <Badge variant="outline" color="blue" radius="sm" tt="none" px={6}>
                          <Code fz="xs">{seg.startSource}</Code>
                        </Badge>
                        <Tooltip label="Remove">
                          <ActionIcon size="xs" variant="subtle" color="red" onClick={() => removeSegment(segIdx)}>
                            <EraserIcon size={11} weight="fill" />
                          </ActionIcon>
                        </Tooltip>
                      </Group>
                    </Paper>
                  )
                }

                // Build breadcrumb items for this segment
                const items: Array<{ type: 'state'; value: string } | { type: 'throw'; value: string; keyIdx: number }> = []
                for (let i = 0; i < seg.keys.length; i++) {
                  const link = linksRef.current.find((l) => l.edge.id === seg.keys[i])
                  if (!link) break
                  const src = nodeId(link.source)
                  const tgt = nodeId(link.target)
                  if (i === 0) items.push({ type: 'state', value: src })
                  items.push({ type: 'throw', value: link.displayLabel, keyIdx: i })
                  const isClosed = tgt === seg.startSource && i === seg.keys.length - 1
                  items.push({ type: 'state', value: isClosed ? `${tgt} ↩` : tgt })
                }
                return (
                  <Paper key={segIdx} withBorder p="xs" radius="sm">
                    <Group gap={4} wrap="wrap" align="center">
                      {items.map((item, itemIdx) =>
                        item.type === 'state' ? (
                          <Badge key={itemIdx} variant="outline" color="gray" radius="sm" tt="none" px={6}>
                            <Code fz="xs">{item.value}</Code>
                          </Badge>
                        ) : (
                          <Group key={itemIdx} gap={2} align="center">
                            <Text size="sm" c="dimmed">—{item.value}→</Text>
                            <Tooltip label="Erase this step">
                              <ActionIcon
                                size="xs"
                                variant="subtle"
                                color="gray"
                                onClick={() => eraseStep(segIdx, item.keyIdx)}
                              >
                                <EraserIcon size={11} />
                              </ActionIcon>
                            </Tooltip>
                          </Group>
                        ),
                      )}
                      <Tooltip label="Remove this path">
                        <ActionIcon size="sm" variant="subtle" color="red" onClick={() => removeSegment(segIdx)}>
                          <EraserIcon size={14} weight="fill" />
                        </ActionIcon>
                      </Tooltip>
                    </Group>
                  </Paper>
                )
              })}
            </Stack>
          )}

          {derivedPattern ? (
            <Group gap="xs">
              <Text size="sm" c="dimmed">Selected pattern:</Text>
              <SiteswapLink pattern={derivedPattern} />
            </Group>
          ) : null}
        </>
      ) : null}
    </Stack>
  )
}

// ── D3 style helpers ──────────────────────────────────────────────────────────

function applyInteractiveStyles(
  edgePaths: d3.Selection<SVGPathElement, SimLink, SVGGElement, unknown>,
  nodeEls: d3.Selection<SVGGElement, SimNode, SVGGElement, unknown> | null,
  segments: SelectionSegment[],
  activeSegIdx: number,
) {
  const allSelected = new Set(segments.flatMap((s) => s.keys))
  const activeSeg = segments[activeSegIdx]
  const nextTarget = activeSeg?.currentTarget ?? null
  const hasSelection = segments.length > 0

  edgePaths
    .classed(classes.selectedEdge, (d) => allSelected.has(d.edge.id))
    .classed(classes.nextEdge, (d) => {
      if (!hasSelection || allSelected.has(d.edge.id)) return false
      return nodeId(d.source) === nextTarget
    })
    .attr('stroke-width', (d) => allSelected.has(d.edge.id) ? 3.5 : 2)
    .attr('opacity', (d) => {
      if (!hasSelection) return 1
      if (allSelected.has(d.edge.id)) return 1
      if (nodeId(d.source) === nextTarget) return 1
      return 0.2
    })

  if (nodeEls) {
    nodeEls.select<SVGCircleElement>('circle')
      .attr('stroke', (d) => {
        if (d.id === nextTarget) return 'var(--mantine-color-blue-5)'
        if (segments.some((s) => s.startSource === d.id || s.currentTarget === d.id)) return 'var(--mantine-color-blue-3)'
        return 'var(--mantine-color-gray-5)'
      })
      .attr('stroke-width', (d) => {
        if (d.id === nextTarget) return 2.5
        if (segments.some((s) => s.startSource === d.id || s.currentTarget === d.id)) return 2
        return 1.5
      })
  }
}

function applyPatternStyles(
  edgePaths: d3.Selection<SVGPathElement, SimLink, SVGGElement, unknown>,
  highlightKeys: Set<string>,
) {
  edgePaths
    .classed(classes.selectedEdge, (d) => highlightKeys.has(d.edge.id))
    .classed(classes.nextEdge, () => false)
    .attr('stroke-width', (d) => highlightKeys.has(d.edge.id) ? 3 : 1.5)
    .attr('opacity', (d) => highlightKeys.has(d.edge.id) ? 1 : 0.2)
}
