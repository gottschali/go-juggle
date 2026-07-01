import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import {
  ActionIcon, Alert, Badge, Box, Code, Group, Paper, Stack, Text, Tooltip,
} from '@mantine/core'
import { EraserIcon } from '@phosphor-icons/react/dist/icons/Eraser'
import {
  buildPatternOverlay,
  computeStateGraph,
  derivePattern,
  type StateEdge,
  type StateGraphData,
  type StateGraphResult,
  type StateNode,
} from '../lib/siteswapStateGraph'
import { buildLinks } from '../graph/renderers/reconcile'
import { mountSvgInteractive, type SvgInteractive } from '../graph/renderers/SvgInteractive'
import type { LayoutId, Positions, SimLink } from '../graph/layouts/types'
import { DEFAULT_FORCE_CONFIG, type ForceConfig } from '../graph/expert/ForceConfig'
import { SiteswapLink } from './SiteswapLink'

const WIDTH = 640
const HEIGHT = 480
const EMPTY_GRAPH: StateGraphData = { nodes: [], edges: [] }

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
  /** Force-simulation physics. Defaults to DEFAULT_FORCE_CONFIG (today's baseline). Only affects layout='force'. */
  forceConfig?: ForceConfig
}

export interface SiteswapStateGraphHandle {
  addNode(node: StateNode, anchorId?: string): void
  addEdge(edge: StateEdge): void
  settle(maxTicks?: number): Positions
  positions(): Positions
}

interface SelectionSegment {
  keys: string[]       // ordered edge ids
  startSource: string
  currentTarget: string
}

interface Stats { nodes: number; edges: number }

function nodeId(n: SimLink['source']): string {
  return typeof n === 'string' ? n : n.id
}

export const SiteswapStateGraph = forwardRef<SiteswapStateGraphHandle, SiteswapStateGraphProps>(
  function SiteswapStateGraph(
    { balls, height, patternView, condensed, excludeHeights, data: externalData, onPatternSelect, layout = 'force', forceConfig = DEFAULT_FORCE_CONFIG },
    ref,
  ) {
    const svgRef = useRef<SVGSVGElement>(null)
    const [derivedPattern, setDerivedPattern] = useState<string | null>(null)
    const [segments, setSegments] = useState<SelectionSegment[]>([])
    const [activeSegIdx, setActiveSegIdx] = useState(-1)
    const [hasInteracted, setHasInteracted] = useState(false)

    // Refs for stable access inside renderer event callbacks (avoid stale closures)
    const segmentsRef = useRef<SelectionSegment[]>([])
    const activeSegIdxRef = useRef(-1)
    const linksRef = useRef<SimLink[]>([])
    const onPatternSelectRef = useRef(onPatternSelect)
    onPatternSelectRef.current = onPatternSelect

    const graphResult = useMemo((): StateGraphResult => {
      if (externalData) return { ok: true, data: externalData }
      return computeStateGraph(balls, height)
    }, [balls, height, externalData])
    const graphError = graphResult.ok ? null : graphResult.error

    // Filtered render graph + pattern-highlight edge ids.
    const { renderGraph, highlightEdgeIds } = useMemo(() => {
      if (!graphResult.ok) return { renderGraph: null as StateGraphData | null, highlightEdgeIds: null as Set<string> | null }
      const data = graphResult.data
      const overlay = patternView ? buildPatternOverlay(patternView, data) : null
      const highlight = overlay?.highlightPath ? new Set(overlay.highlightPath.edgeIds) : null
      let filterSet: Set<string> | null = null
      if (overlay?.highlightPath && condensed) filterSet = new Set(overlay.highlightPath.nodeIds)
      const nodes = filterSet ? data.nodes.filter((n) => filterSet!.has(n.id)) : data.nodes
      const edges = (filterSet ? data.edges.filter((e) => filterSet!.has(e.source) && filterSet!.has(e.target)) : data.edges)
        .filter((e) => !excludeHeights?.includes(e.meta!.height))
      return { renderGraph: { nodes, edges }, highlightEdgeIds: highlight }
    }, [graphResult, patternView, condensed, excludeHeights])

    const links = useMemo(() => (renderGraph ? buildLinks(renderGraph) : []), [renderGraph])
    linksRef.current = links

    const stats = useMemo((): Stats | null => {
      if (!renderGraph) return null
      return { nodes: renderGraph.nodes.length, edges: renderGraph.edges.length }
    }, [renderGraph])

    const isPatternView = Boolean(patternView)

    // ── Selection state machine (pure React; reacts to renderer events) ──────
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
            linksRef.current.filter((l) => seg.keys.includes(l.edge.id)).map((l) => l.edge),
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

    function handleEdgeClick(edgeId: string) {
      const link = linksRef.current.find((l) => l.edge.id === edgeId)
      if (!link) return
      const key = edgeId
      const src = nodeId(link.source)
      const tgt = nodeId(link.target)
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
            : segs.map((s, j) => (j === i ? { ...s, keys: newKeys, currentTarget: newTgt } : s))
          commitSegments(updated, Math.min(i, updated.length - 1))
          return
        }
      }

      // Does this edge continue an existing segment?
      for (let i = segs.length - 1; i >= 0; i--) {
        if (segs[i].currentTarget === src) {
          const next = segs.map((s, j) => (j === i ? { ...s, keys: [...s.keys, key], currentTarget: tgt } : s))
          commitSegments(next, i)
          return
        }
      }

      // New disconnected segment
      commitSegments([...segs, { keys: [key], startSource: src, currentTarget: tgt }], segs.length)
    }

    function handleNodeClick(clickedId: string) {
      const segs = segmentsRef.current
      const activeIdx = activeSegIdxRef.current
      const activeSeg = activeIdx >= 0 ? segs[activeIdx] : null
      const currentPos = activeSeg?.currentTarget ?? null

      // Clicking the current position: deselect last step (or remove pending start)
      if (currentPos === clickedId && activeSeg) {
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
        // Find edges from currentPos to clickedId; pick lowest height
        const candidates = linksRef.current.filter(
          (l) => nodeId(l.source) === currentPos && nodeId(l.target) === clickedId,
        )
        if (candidates.length > 0) {
          const best = candidates.reduce((a, b) => (a.height <= b.height ? a : b))
          const next = segs.map((s, j) =>
            j === activeIdx ? { ...s, keys: [...s.keys, best.edge.id], currentTarget: clickedId } : s,
          )
          commitSegments(next, activeIdx)
          return
        }
      }

      // No active segment or no direct edge: set/replace a pending start at this node
      const emptyIdx = segs.findIndex((s) => s.keys.length === 0)
      if (emptyIdx >= 0) {
        const updated = segs.map((s, i) =>
          i === emptyIdx ? { keys: [], startSource: clickedId, currentTarget: clickedId } : s,
        )
        commitSegments(updated, emptyIdx)
      } else {
        commitSegments([...segs, { keys: [], startSource: clickedId, currentTarget: clickedId }], segs.length)
      }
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

    // ── Renderer lifecycle ───────────────────────────────────────────────────
    const rendererRef = useRef<SvgInteractive | null>(null)
    const renderGraphRef = useRef(renderGraph)
    renderGraphRef.current = renderGraph
    const layoutRef = useRef(layout)
    layoutRef.current = layout
    const handleEdgeClickRef = useRef(handleEdgeClick)
    handleEdgeClickRef.current = handleEdgeClick
    const handleNodeClickRef = useRef(handleNodeClick)
    handleNodeClickRef.current = handleNodeClick

    useEffect(() => {
      if (!svgRef.current) return
      const r = mountSvgInteractive(svgRef.current, {
        graph: renderGraphRef.current ?? EMPTY_GRAPH,
        initialLayout: layoutRef.current,
        width: WIDTH,
        height: HEIGHT,
      })
      r.onEdgeClick((id) => handleEdgeClickRef.current(id))
      r.onNodeClick((id) => handleNodeClickRef.current(id))
      rendererRef.current = r
      return () => { r.destroy(); rendererRef.current = null }
    }, [])

    useEffect(() => { rendererRef.current?.reconcile(renderGraph ?? EMPTY_GRAPH) }, [renderGraph])
    useEffect(() => { rendererRef.current?.setLayout(layout) }, [layout])
    useEffect(() => { rendererRef.current?.setForceConfig(forceConfig) }, [forceConfig])

    // Reset selection whenever the underlying graph/filter/layout changes (matches prior teardown).
    useEffect(() => {
      segmentsRef.current = []
      activeSegIdxRef.current = -1
      setSegments([])
      setActiveSegIdx(-1)
      setDerivedPattern(null)
    }, [graphResult, patternView, condensed, excludeHeights, layout])

    // Push view (highlight or selection styling) to the renderer.
    useEffect(() => {
      const r = rendererRef.current
      if (!r) return
      if (isPatternView) {
        r.setView({ readOnly: true, highlightEdgeIds: highlightEdgeIds ?? new Set() })
      } else {
        const selectedEdgeIds = new Set(segments.flatMap((s) => s.keys))
        const activeSeg = activeSegIdx >= 0 ? segments[activeSegIdx] : undefined
        const touchedNodeIds = new Set<string>()
        for (const s of segments) { touchedNodeIds.add(s.startSource); touchedNodeIds.add(s.currentTarget) }
        r.setView({ selectedEdgeIds, nextTargetId: activeSeg?.currentTarget ?? null, touchedNodeIds })
      }
    }, [segments, activeSegIdx, isPatternView, highlightEdgeIds])

    useImperativeHandle(ref, () => ({
      addNode: (node, anchorId) => rendererRef.current?.addNode(node, anchorId),
      addEdge: (edge) => rendererRef.current?.addEdge(edge),
      settle: (maxTicks) => rendererRef.current?.settle(maxTicks) ?? {},
      positions: () => rendererRef.current?.positions() ?? {},
    }), [])

    // ── Render ────────────────────────────────────────────────────────────────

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

        {stats ? (
          <Text size="xs" c="dimmed">
            {stats.nodes} states · {stats.edges} transitions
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
  },
)
