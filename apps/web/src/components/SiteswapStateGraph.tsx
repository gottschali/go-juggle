import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { ActionIcon, Badge, Box, Code, Group, Paper, Stack, Text, Tooltip } from '@mantine/core'
import { useElementSize, useMergedRef } from '@mantine/hooks'
import { Link } from 'react-router-dom'
import { ClearIcon, StateGraphIcon, ExitFullscreenIcon, FullscreenIcon } from '../icons'
import {
  buildPatternOverlay,
  derivePattern,
  withoutHeights,
  type StateEdge,
  type StateGraphData,
  type StateNode,
} from '../lib/siteswapStateGraph'
import { buildLinks } from '../graph/renderers/reconcile'
import { mountSvgInteractive, type SvgInteractive } from '../graph/renderers/SvgInteractive'
import type { LayoutId, Positions, SimLink } from '../graph/layouts/types'
import { DEFAULT_FORCE_CONFIG, type ForceConfig } from '../graph/expert/ForceConfig'
import { SiteswapLink } from './SiteswapLink'
import { accentColor, dangerColor, neutralColor } from '../colors'
import { useTranslation } from 'react-i18next'

/**
 * The drawing's height for its width: landscape on a wide screen, square
 * on a phone (a force layout comes out about as wide as tall). The layout runs at this real size and the view zooms to fit
 * it, so a phone gets a graph drawn for it rather than a desktop one scaled
 * down to half.
 */
const graphHeight = (width: number) =>
  Math.round(width < 600 ? Math.min(width, 480) : Math.min(width * 0.75, 480))

export interface SiteswapStateGraphProps {
  /**
   * When set, highlight the edges of this siteswap pattern and make the
   * graph read-only (no interactive selection).
   */
  patternView?: string
  /**
   * Only show the states visited by `patternView`. Requires `patternView`.
   */
  condensed?: boolean
  /**
   * A state to point out (read-only `patternView` only). Matched ignoring
   * trailing zeros, since the graph pads states to its height.
   */
  highlightState?: string | null
  /**
   * States to mark as chosen, by id. In a read-only graph a click on a state
   * then still reaches `onStateClick`, so they can be picked from the drawing.
   */
  markedStates?: string[]
  /**
   * Draw the graph without selection, even with no `patternView`: just the
   * highlighted `highlightState` in it.
   */
  readOnly?: boolean
  /** Leave out the line counting the states and transitions drawn. */
  hideStats?: boolean
  /** Transitions (edge ids) to point out as just taken, drawn like the pattern's own. */
  highlightEdges?: string[]
  /** What has been visited, drawn dimly: states and the edges (ids) walked between them. */
  visited?: { states: string[]; edges: string[] }
  /**
   * Called with a state's id when it is clicked. The click then only does that:
   * it no longer starts a path in the selection (edges still build one).
   */
  onStateClick?: (stateId: string) => void
  /** Where the full graph app opens for this graph: a small link icon in the corner. */
  exploreHref?: string
  /** Throw heights to hide from the graph (client-side filter). */
  excludeHeights?: number[]
  /** Multiplex throws to hide, as the graph labels them ("[43]"). */
  excludeThrows?: string[]
  /**
   * With heights hidden, also hide the states and throws no pattern can
   * use any more (those on no cycle). Defaults to true.
   */
  hideDeadEnds?: boolean
  /** Graph data, computed by the Go WASM module (fetchGraphJSON). */
  data: StateGraphData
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
  keys: string[] // ordered edge ids
  startSource: string
  currentTarget: string
}

interface Stats {
  nodes: number
  edges: number
}

/** A vanilla state without its trailing (empty) beats: "11100" and "111" are one state. */
function trimState(state: string): string {
  return state.replace(/0+$/, '')
}

function nodeId(n: SimLink['source']): string {
  return typeof n === 'string' ? n : n.id
}

export const SiteswapStateGraph = forwardRef<SiteswapStateGraphHandle, SiteswapStateGraphProps>(
  function SiteswapStateGraph(
    {
      patternView,
      condensed,
      highlightState,
      markedStates,
      readOnly,
      hideStats,
      exploreHref,
      onStateClick,
      highlightEdges,
      visited,
      excludeHeights,
      excludeThrows,
      hideDeadEnds = true,
      data,
      onPatternSelect,
      layout = 'force',
      forceConfig = DEFAULT_FORCE_CONFIG,
    },
    ref,
  ) {
    const { t } = useTranslation()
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

    // Filtered render graph + pattern-highlight edge ids.
    const { renderGraph, highlightEdgeIds } = useMemo(() => {
      const overlay = patternView ? buildPatternOverlay(patternView, data) : null
      const highlight = overlay?.highlightPath ? new Set(overlay.highlightPath.edgeIds) : null
      let filterSet: Set<string> | null = null
      if (overlay?.highlightPath && condensed) filterSet = new Set(overlay.highlightPath.nodeIds)
      const nodes = filterSet ? data.nodes.filter((n) => filterSet!.has(n.id)) : data.nodes
      const edges = filterSet
        ? data.edges.filter((e) => filterSet!.has(e.source) && filterSet!.has(e.target))
        : data.edges
      const renderGraph = withoutHeights(
        { nodes, edges },
        excludeHeights,
        hideDeadEnds,
        excludeThrows,
      )
      return { renderGraph, highlightEdgeIds: highlight }
    }, [data, patternView, condensed, excludeHeights, excludeThrows, hideDeadEnds])

    const links = useMemo(() => buildLinks(renderGraph), [renderGraph])
    linksRef.current = links

    const stats = useMemo(
      (): Stats => ({ nodes: renderGraph.nodes.length, edges: renderGraph.edges.length }),
      [renderGraph],
    )

    const isPatternView = Boolean(patternView) || Boolean(readOnly)

    const highlightNodeIds = useMemo(() => {
      const ids = new Set(markedStates)
      if (highlightState) {
        const want = trimState(highlightState)
        const id = renderGraph.nodes.find((n) => trimState(n.id) === want)?.id
        if (id) ids.add(id)
      }
      return ids
    }, [renderGraph, highlightState, markedStates])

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
          const prev =
            newKeys.length > 0
              ? linksRef.current.find((l) => l.edge.id === newKeys[newKeys.length - 1])
              : undefined
          const newTgt = prev ? nodeId(prev.target) : segs[i].startSource
          const updated =
            newKeys.length === 0
              ? segs.filter((_, j) => j !== i)
              : segs.map((s, j) => (j === i ? { ...s, keys: newKeys, currentTarget: newTgt } : s))
          commitSegments(updated, Math.min(i, updated.length - 1))
          return
        }
      }

      // Does this edge continue an existing segment?
      for (let i = segs.length - 1; i >= 0; i--) {
        if (segs[i].currentTarget === src) {
          const next = segs.map((s, j) =>
            j === i ? { ...s, keys: [...s.keys, key], currentTarget: tgt } : s,
          )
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
          const updated =
            newKeys.length === 0
              ? segs.filter((_, j) => j !== activeIdx)
              : segs.map((s, j) => {
                  if (j !== activeIdx) return s
                  const prev = linksRef.current.find(
                    (l) => l.edge.id === newKeys[newKeys.length - 1],
                  )
                  return {
                    ...s,
                    keys: newKeys,
                    currentTarget: prev ? nodeId(prev.target) : s.startSource,
                  }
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
            j === activeIdx
              ? { ...s, keys: [...s.keys, best.edge.id], currentTarget: clickedId }
              : s,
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
        commitSegments(
          [...segs, { keys: [], startSource: clickedId, currentTarget: clickedId }],
          segs.length,
        )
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
        const lastLink = linksRef.current.find(
          (l) => l.edge.id === beforeKeys[beforeKeys.length - 1],
        )
        result.push({
          keys: beforeKeys,
          startSource: seg.startSource,
          currentTarget: lastLink ? nodeId(lastLink.target) : seg.startSource,
        })
      }
      if (afterKeys.length > 0) {
        const removedLink = linksRef.current.find((l) => l.edge.id === seg.keys[keyIdx])
        const afterStart = removedLink ? nodeId(removedLink.target) : seg.currentTarget
        const lastAfterLink = linksRef.current.find(
          (l) => l.edge.id === afterKeys[afterKeys.length - 1],
        )
        result.push({
          keys: afterKeys,
          startSource: afterStart,
          currentTarget: lastAfterLink ? nodeId(lastAfterLink.target) : afterStart,
        })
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
    // The box's measured width; until it is known, a desktop-sized default.
    const box = useElementSize()
    // Full screen: the box fills the window (a fixed overlay, so it works on a phone too) and
    // asks the browser for the real thing where it can; Esc leaves either.
    const stageRef = useRef<HTMLDivElement>(null)
    const boxRef = useMergedRef(box.ref, stageRef)
    const [expanded, setExpanded] = useState(false)
    useEffect(() => {
      if (!expanded) return
      const onKey = (event: KeyboardEvent) => {
        if (event.key === 'Escape') setExpanded(false)
      }
      // Leaving the browser's full screen (its own Esc) leaves ours too.
      const onFullscreenChange = () => {
        if (!document.fullscreenElement) setExpanded(false)
      }
      document.addEventListener('keydown', onKey)
      document.addEventListener('fullscreenchange', onFullscreenChange)
      return () => {
        document.removeEventListener('keydown', onKey)
        document.removeEventListener('fullscreenchange', onFullscreenChange)
      }
    }, [expanded])
    const toggleFullscreen = () => {
      if (expanded) {
        if (document.fullscreenElement === stageRef.current) void document.exitFullscreen()
        setExpanded(false)
      } else {
        setExpanded(true)
        // Best effort: refused where full screen isn't allowed (an iPhone), the overlay stays.
        stageRef.current?.requestFullscreen?.().catch(() => {})
      }
    }
    const inlineHeight = box.width > 0 ? graphHeight(box.width) : 480
    const drawHeight = expanded && box.height > 0 ? box.height : inlineHeight
    const sizeRef = useRef({ width: box.width || 640, height: drawHeight })
    sizeRef.current = { width: box.width || 640, height: drawHeight }
    const handleEdgeClickRef = useRef(handleEdgeClick)
    handleEdgeClickRef.current = handleEdgeClick
    const handleNodeClickRef = useRef(handleNodeClick)
    handleNodeClickRef.current = onStateClick ?? handleNodeClick

    useEffect(() => {
      if (!svgRef.current) return
      const r = mountSvgInteractive(svgRef.current, {
        graph: renderGraphRef.current,
        initialLayout: layoutRef.current,
        width: sizeRef.current.width,
        height: sizeRef.current.height,
      })
      r.onEdgeClick((id) => handleEdgeClickRef.current(id))
      r.onNodeClick((id) => handleNodeClickRef.current(id))
      rendererRef.current = r
      return () => {
        r.destroy()
        rendererRef.current = null
      }
    }, [])

    useEffect(() => {
      rendererRef.current?.reconcile(renderGraph)
    }, [renderGraph])
    useEffect(() => {
      if (box.width > 0) rendererRef.current?.setSize(box.width, drawHeight)
    }, [box.width, drawHeight])
    useEffect(() => {
      rendererRef.current?.setLayout(layout)
    }, [layout])
    useEffect(() => {
      rendererRef.current?.setForceConfig(forceConfig)
    }, [forceConfig])

    // Reset selection whenever the underlying graph/filter/layout changes (matches prior teardown).
    useEffect(() => {
      segmentsRef.current = []
      activeSegIdxRef.current = -1
      setSegments([])
      setActiveSegIdx(-1)
      setDerivedPattern(null)
    }, [data, patternView, condensed, excludeHeights, excludeThrows, layout])

    // Push view (highlight or selection styling) to the renderer.
    useEffect(() => {
      const r = rendererRef.current
      if (!r) return
      if (isPatternView) {
        r.setView({
          readOnly: true,
          highlightEdgeIds: new Set([...(highlightEdgeIds ?? []), ...(highlightEdges ?? [])]),
          highlightNodeIds,
          pickNodes: markedStates !== undefined,
          dimEdgeIds: new Set(visited?.edges),
          dimNodeIds: new Set(visited?.states),
        })
      } else {
        const selectedEdgeIds = new Set(segments.flatMap((s) => s.keys))
        const activeSeg = activeSegIdx >= 0 ? segments[activeSegIdx] : undefined
        const touchedNodeIds = new Set<string>()
        for (const s of segments) {
          touchedNodeIds.add(s.startSource)
          touchedNodeIds.add(s.currentTarget)
        }
        r.setView({
          selectedEdgeIds,
          nextTargetId: activeSeg?.currentTarget ?? null,
          touchedNodeIds,
        })
      }
    }, [
      segments,
      activeSegIdx,
      isPatternView,
      highlightEdgeIds,
      highlightNodeIds,
      markedStates,
      highlightEdges,
      visited,
    ])

    useImperativeHandle(
      ref,
      () => ({
        addNode: (node, anchorId) => rendererRef.current?.addNode(node, anchorId),
        addEdge: (edge) => rendererRef.current?.addEdge(edge),
        settle: (maxTicks) => rendererRef.current?.settle(maxTicks) ?? {},
        positions: () => rendererRef.current?.positions() ?? {},
      }),
      [],
    )

    // ── Render ────────────────────────────────────────────────────────────────

    return (
      <Stack gap="xs">
        {/* The box leaves the page while it fills the window: this keeps the page from jumping. */}
        {expanded ? <div style={{ height: inlineHeight }} /> : null}
        <Box
          ref={boxRef}
          style={{
            border: '1px solid var(--mantine-color-default-border)',
            borderRadius: 'var(--mantine-radius-md)',
            overflow: 'hidden',
            background: 'var(--mantine-color-body)',
            position: 'relative',
            ...(expanded
              ? {
                  position: 'fixed',
                  inset: 0,
                  zIndex: 400,
                  height: '100dvh',
                  borderRadius: 0,
                  border: 'none',
                }
              : {}),
          }}
        >
          {exploreHref && (
            <Tooltip label={t('stateGraph.openInTheGraphApp', 'Open in the graph app')}>
              <ActionIcon
                component={Link}
                to={exploreHref}
                color={neutralColor}
                size="sm"
                aria-label={t('stateGraph.openInTheGraphApp', 'Open in the graph app')}
                style={{ position: 'absolute', top: 6, right: 6, zIndex: 1 }}
              >
                <StateGraphIcon size={14} />
              </ActionIcon>
            </Tooltip>
          )}
          <Tooltip
            label={
              expanded
                ? t('shared.exitFullScreen', 'Exit full screen')
                : t('shared.fullScreen', 'Full screen')
            }
          >
            <ActionIcon
              color={neutralColor}
              size="sm"
              aria-label={
                expanded
                  ? t('shared.exitFullScreen', 'Exit full screen')
                  : t('shared.fullScreen', 'Full screen')
              }
              onClick={toggleFullscreen}
              style={{ position: 'absolute', top: 6, right: exploreHref ? 34 : 6, zIndex: 1 }}
            >
              {expanded ? <ExitFullscreenIcon size={14} /> : <FullscreenIcon size={14} />}
            </ActionIcon>
          </Tooltip>
          <svg ref={svgRef} style={{ display: 'block', width: '100%', height: drawHeight }} />
        </Box>

        {!hideStats && (
          <Text size="xs" c="dimmed">
            {t(
              'stateGraph.nodesStatesEdgesTransitions',
              '{{nodes}} states · {{edges}} transitions',
              { nodes: stats.nodes, edges: stats.edges },
            )}
          </Text>
        )}

        {/* Interactive selection UI (hidden in patternView mode) */}
        {!isPatternView ? (
          <>
            {!hasInteracted ? (
              <Text size="sm" c="dimmed">
                {t(
                  'stateGraph.clickEdgesToBuildASiteswapCycleDragNodes',
                  'Click edges to build a siteswap cycle. Drag nodes to rearrange.',
                )}
              </Text>
            ) : segments.length === 0 ? null : (
              <Stack gap="xs">
                {segments.map((seg, segIdx) => {
                  // Pending segment: no edges yet, just a chosen starting node
                  if (seg.keys.length === 0) {
                    return (
                      <Paper key={segIdx} p="xs" radius="sm">
                        <Group gap={4} align="center">
                          <Text size="xs" c="dimmed">
                            {t('stateGraph.startingAt', 'starting at')}
                          </Text>
                          <Badge variant="outline" color={accentColor} radius="sm" tt="none" px={6}>
                            <Code fz="xs">{seg.startSource}</Code>
                          </Badge>
                          <Tooltip label={t('common:remove', 'Remove')}>
                            <ActionIcon
                              aria-label={t('common:remove', 'Remove')}
                              size="xs"
                              color={dangerColor}
                              onClick={() => removeSegment(segIdx)}
                            >
                              <ClearIcon size={11} weight="fill" />
                            </ActionIcon>
                          </Tooltip>
                        </Group>
                      </Paper>
                    )
                  }

                  // Build breadcrumb items for this segment
                  const items: Array<
                    | { type: 'state'; value: string }
                    | { type: 'throw'; value: string; keyIdx: number }
                  > = []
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
                    <Paper key={segIdx} p="xs" radius="sm">
                      <Group gap={4} wrap="wrap" align="center">
                        {items.map((item, itemIdx) =>
                          item.type === 'state' ? (
                            <Badge
                              key={itemIdx}
                              variant="outline"
                              color={neutralColor}
                              radius="sm"
                              tt="none"
                              px={6}
                            >
                              <Code fz="xs">{item.value}</Code>
                            </Badge>
                          ) : (
                            <Group key={itemIdx} gap={2} align="center">
                              <Text size="sm" c="dimmed">
                                {/* eslint-disable-next-line gojuggle/no-em-dash -- arrow glyph, not a written dash */}
                                —{item.value}→
                              </Text>
                              <Tooltip label={t('stateGraph.eraseThisStep', 'Erase this step')}>
                                <ActionIcon
                                  aria-label={t('stateGraph.eraseThisStep', 'Erase this step')}
                                  size="xs"
                                  color={neutralColor}
                                  onClick={() => eraseStep(segIdx, item.keyIdx)}
                                >
                                  <ClearIcon size={11} />
                                </ActionIcon>
                              </Tooltip>
                            </Group>
                          ),
                        )}
                        <Tooltip label={t('stateGraph.removeThisPath', 'Remove this path')}>
                          <ActionIcon
                            aria-label={t('stateGraph.removeThisPath', 'Remove this path')}
                            size="sm"
                            color={dangerColor}
                            onClick={() => removeSegment(segIdx)}
                          >
                            <ClearIcon size={14} weight="fill" />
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
                <Text size="sm" c="dimmed">
                  {t('stateGraph.selectedPattern', 'Selected pattern:')}
                </Text>
                <SiteswapLink pattern={derivedPattern} />
              </Group>
            ) : null}
          </>
        ) : null}
      </Stack>
    )
  },
)
