import { useEffect, useRef, useState } from 'react'
import * as d3 from 'd3'
import { Alert, Box, Group, Stack, Text } from '@mantine/core'
import { computeStateGraph, derivePattern, type StateEdge } from '../lib/siteswapStateGraph'
import { SiteswapLink } from './SiteswapLink'
import classes from './SiteswapStateGraph.module.css'

export interface SiteswapStateGraphProps {
  balls: number
  height: number
  onPatternSelect?: (pattern: string) => void
}

const NODE_RADIUS = 20
const WIDTH = 640
const HEIGHT = 480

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

function edgeKey(e: StateEdge): string {
  return `${e.source}:${e.target}:${e.label}`
}

/** Quadratic bezier path from (sx,sy) to near (tx,ty) with a perpendicular offset. */
function curvePath(
  sx: number, sy: number,
  tx: number, ty: number,
  perpOffset: number,
): { d: string; labelX: number; labelY: number } {
  const mx = (sx + tx) / 2
  const my = (sy + ty) / 2
  const dx = tx - sx
  const dy = ty - sy
  const len = Math.sqrt(dx * dx + dy * dy) || 1
  const cpx = mx + (-dy / len) * perpOffset
  const cpy = my + (dx / len) * perpOffset

  // Shorten endpoint to node edge along the bezier tangent at t=1
  const tangDx = tx - cpx
  const tangDy = ty - cpy
  const tangLen = Math.sqrt(tangDx * tangDx + tangDy * tangDy) || 1
  const ex = tx - (tangDx / tangLen) * (NODE_RADIUS + 2)
  const ey = ty - (tangDy / tangLen) * (NODE_RADIUS + 2)

  // Label at bezier midpoint (t=0.5)
  const labelX = 0.25 * sx + 0.5 * cpx + 0.25 * tx
  const labelY = 0.25 * sy + 0.5 * cpy + 0.25 * ty

  return { d: `M ${sx} ${sy} Q ${cpx} ${cpy} ${ex} ${ey}`, labelX, labelY }
}

/** Circular self-loop path above the node. */
function selfLoopPath(
  x: number, y: number,
): { d: string; labelX: number; labelY: number } {
  const r = 22
  const startX = x - 6
  const startY = y - NODE_RADIUS + 2
  const endX = x + 6
  const endY = y - NODE_RADIUS + 2
  const d = `M ${startX} ${startY} A ${r} ${r} 0 1 1 ${endX} ${endY}`
  return { d, labelX: x, labelY: y - NODE_RADIUS - r * 1.8 }
}

interface SimNode extends d3.SimulationNodeDatum {
  id: string
}

interface SimLink {
  source: SimNode | string
  target: SimNode | string
  label: number
  isSelfLoop: boolean
  edge: StateEdge
}

export function SiteswapStateGraph({ balls, height, onPatternSelect }: SiteswapStateGraphProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [pattern, setPattern] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Stable ref to avoid stale closures in D3 handlers
  const selectionRef = useRef<Set<string>>(new Set())
  const patternSetterRef = useRef(setPattern)
  patternSetterRef.current = setPattern
  const onPatternSelectRef = useRef(onPatternSelect)
  onPatternSelectRef.current = onPatternSelect
  const linksRef = useRef<SimLink[]>([])

  useEffect(() => {
    if (!svgRef.current) return

    selectionRef.current = new Set()
    setPattern(null)
    setError(null)

    const result = computeStateGraph(balls, height)
    if (!result.ok) {
      setError(result.error)
      d3.select(svgRef.current).selectAll('*').remove()
      return
    }

    const { nodes: rawNodes, edges: rawEdges } = result.data
    const nodes: SimNode[] = rawNodes.map((n) => ({ id: n.id }))
    const links: SimLink[] = rawEdges.map((e) => ({
      source: e.source,
      target: e.target,
      label: e.label,
      isSelfLoop: e.isSelfLoop,
      edge: e,
    }))
    linksRef.current = links

    const svg = d3.select(svgRef.current)
    svg.selectAll('*').remove()
    svg
      .attr('viewBox', `0 0 ${WIDTH} ${HEIGHT}`)
      .attr('width', '100%')

    // Arrow marker (tip at refX, adjusted for node radius in path computation)
    const defs = svg.append('defs')
    defs
      .append('marker')
      .attr('id', 'arrowhead')
      .attr('viewBox', '0 0 10 10')
      .attr('refX', 9)
      .attr('refY', 5)
      .attr('markerWidth', 6)
      .attr('markerHeight', 6)
      .attr('orient', 'auto-start-reverse')
      .append('path')
      .attr('d', 'M 0 0 L 10 5 L 0 10 z')
      .attr('fill', 'context-stroke')

    const g = svg.append('g')

    // Zoom + pan
    svg.call(
      d3.zoom<SVGSVGElement, unknown>()
        .scaleExtent([0.3, 4])
        .on('zoom', (event) => g.attr('transform', event.transform)),
    )

    const simulation = d3
      .forceSimulation(nodes)
      .force(
        'link',
        d3.forceLink<SimNode, SimLink>(links)
          .id((d) => d.id)
          .distance(Math.max(80, 240 / Math.max(rawNodes.length, 1))),
      )
      .force('charge', d3.forceManyBody().strength(-220))
      .force('center', d3.forceCenter(WIDTH / 2, HEIGHT / 2))
      .force('collision', d3.forceCollide(NODE_RADIUS * 2))

    // Edge groups: path + transparent hit area + label
    const edgeGroup = g.append('g').attr('class', 'edges')

    const edgeEls = edgeGroup
      .selectAll<SVGGElement, SimLink>('g.edge')
      .data(links)
      .join('g')
      .attr('class', 'edge')

    const hitAreas = edgeEls.append('path').attr('class', classes.hitArea)

    const edgePaths = edgeEls
      .append('path')
      .attr('class', classes.edgePath)
      .attr('stroke', (d) => edgeColor(d.label))
      .attr('stroke-width', 2)
      .attr('marker-end', 'url(#arrowhead)')
      .attr('pointer-events', 'none')

    const edgeLabels = edgeEls
      .append('text')
      .attr('class', classes.edgeLabel)
      .attr('fill', (d) => edgeColor(d.label))
      .text((d) => d.label)

    // Node group
    const nodeGroup = g.append('g').attr('class', 'nodes')

    const nodeEls = nodeGroup
      .selectAll<SVGGElement, SimNode>('g.node')
      .data(nodes)
      .join('g')
      .attr('class', 'node')
      .call(
        d3
          .drag<SVGGElement, SimNode>()
          .on('start', (event, d) => {
            if (!event.active) simulation.alphaTarget(0.3).restart()
            d.fx = d.x
            d.fy = d.y
          })
          .on('drag', (event, d) => {
            d.fx = event.x
            d.fy = event.y
          })
          .on('end', (event, d) => {
            if (!event.active) simulation.alphaTarget(0)
            d.fx = null
            d.fy = null
          }),
      )

    nodeEls
      .append('circle')
      .attr('r', NODE_RADIUS)
      .attr('fill', 'var(--mantine-color-body)')
      .attr('stroke', 'var(--mantine-color-gray-5)')
      .attr('stroke-width', 1.5)

    nodeEls
      .append('text')
      .attr('class', classes.nodeLabel)
      .text((d) => d.id)

    // Toggle edge selection on click
    function handleEdgeClick(_event: MouseEvent, d: SimLink) {
      const key = edgeKey(d.edge)
      const sel = selectionRef.current
      if (sel.has(key)) sel.delete(key)
      else sel.add(key)

      // Restyle all edges
      edgePaths
        .attr('stroke-width', (link) => (sel.has(edgeKey(link.edge)) ? 3.5 : 2))
        .classed(classes.selectedEdge, (link) => sel.has(edgeKey(link.edge)))

      // Derive siteswap pattern from selected edges
      const selectedEdges = new Set(
        linksRef.current
          .filter((link) => sel.has(edgeKey(link.edge)))
          .map((link) => link.edge),
      )
      const derived = derivePattern(selectedEdges)
      patternSetterRef.current(derived)
      onPatternSelectRef.current?.(derived ?? '')
    }

    hitAreas.on('click', handleEdgeClick)

    simulation.on('tick', () => {
      edgeEls.each(function (d) {
        const sx = (d.source as SimNode).x ?? 0
        const sy = (d.source as SimNode).y ?? 0
        const tx = (d.target as SimNode).x ?? 0
        const ty = (d.target as SimNode).y ?? 0

        const { d: pathD, labelX, labelY } = d.isSelfLoop
          ? selfLoopPath(sx, sy)
          : curvePath(sx, sy, tx, ty, 30)

        d3.select(this).select(`.${classes.edgePath}`).attr('d', pathD)
        d3.select(this).select(`.${classes.hitArea}`).attr('d', pathD)
        d3.select(this)
          .select(`.${classes.edgeLabel}`)
          .attr('x', labelX)
          .attr('y', labelY)
      })

      nodeEls.attr('transform', (d) => `translate(${d.x ?? 0},${d.y ?? 0})`)
    })

    return () => {
      simulation.stop()
      svg.on('.zoom', null)
    }
  }, [balls, height])

  return (
    <Stack gap="xs">
      {error ? (
        <Alert color="red" title="Cannot compute state graph">
          {error}
        </Alert>
      ) : null}

      <Box
        style={{
          border: '1px solid var(--mantine-color-default-border)',
          borderRadius: 'var(--mantine-radius-md)',
          overflow: 'hidden',
          background: 'var(--mantine-color-body)',
        }}
      >
        <svg ref={svgRef} style={{ display: 'block', width: '100%', height: HEIGHT }} />
      </Box>

      {pattern ? (
        <Group gap="xs">
          <Text size="sm" c="dimmed">
            Selected pattern:
          </Text>
          <SiteswapLink pattern={pattern} />
        </Group>
      ) : (
        <Text size="sm" c="dimmed">
          Click edges to build a siteswap cycle. Drag nodes to rearrange.
        </Text>
      )}
    </Stack>
  )
}
