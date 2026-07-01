import * as d3 from 'd3'
import { DEFAULT_FORCE_CONFIG, type ForceConfig } from '../expert/ForceConfig'
import { getLayout } from '../layouts/registry'
import type { ForceHandle, LayoutId, Positions, SimLink, SimNode, SimulationLayout } from '../layouts/types'
import type { StateEdge, StateGraphData, StateNode } from '../../lib/siteswapStateGraph'
import { buildLinks, reconcileNodes } from './reconcile'
import classes from '../../components/SiteswapStateGraph.module.css'

const NODE_RADIUS = 20
const DEFAULT_WIDTH = 640
const DEFAULT_HEIGHT = 480
const JITTER = 15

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
function edgeColor(height: number): string {
  return EDGE_COLORS[Math.abs(height) % EDGE_COLORS.length]
}

function selfLoopPath(x: number, y: number) {
  const r = 22
  return {
    d: `M ${x - 6} ${y - NODE_RADIUS + 2} A ${r} ${r} 0 1 1 ${x + 6} ${y - NODE_RADIUS + 2}`,
    labelX: x,
    labelY: y - NODE_RADIUS - r * 1.8,
  }
}
function straightPath(sx: number, sy: number, tx: number, ty: number) {
  const dx = tx - sx, dy = ty - sy
  const len = Math.sqrt(dx * dx + dy * dy) || 1
  const ex = tx - (dx / len) * (NODE_RADIUS + 3)
  const ey = ty - (dy / len) * (NODE_RADIUS + 3)
  return { d: `M ${sx} ${sy} L ${ex} ${ey}`, labelX: (sx + ex) / 2, labelY: (sy + ey) / 2 - 8 }
}
function curvePath(sx: number, sy: number, tx: number, ty: number, perpOffset: number) {
  const dx = tx - sx, dy = ty - sy
  const len = Math.sqrt(dx * dx + dy * dy) || 1
  const cpx = (sx + tx) / 2 + (-dy / len) * perpOffset
  const cpy = (sy + ty) / 2 + (dx / len) * perpOffset
  const tdx = tx - cpx, tdy = ty - cpy
  const tlen = Math.sqrt(tdx * tdx + tdy * tdy) || 1
  const ex = tx - (tdx / tlen) * (NODE_RADIUS + 3)
  const ey = ty - (tdy / tlen) * (NODE_RADIUS + 3)
  return {
    d: `M ${sx} ${sy} Q ${cpx} ${cpy} ${ex} ${ey}`,
    labelX: 0.25 * sx + 0.5 * cpx + 0.25 * tx,
    labelY: 0.25 * sy + 0.5 * cpy + 0.25 * ty,
  }
}
function edgePath(sx: number, sy: number, tx: number, ty: number, perpOffset: number, isSelfLoop: boolean) {
  if (isSelfLoop) return selfLoopPath(sx, sy)
  if (perpOffset === 0) return straightPath(sx, sy, tx, ty)
  return curvePath(sx, sy, tx, ty, perpOffset)
}
function nodeId(n: SimNode | string): string {
  return typeof n === 'string' ? n : n.id
}
function jitterVal(): number {
  return (Math.random() - 0.5) * 2 * JITTER
}

export interface RenderView {
  readOnly?: boolean
  highlightEdgeIds?: Set<string>
  selectedEdgeIds?: Set<string>
  nextTargetId?: string | null
  touchedNodeIds?: Set<string>
}

export interface SvgInteractiveOpts {
  graph: StateGraphData
  initialLayout: LayoutId
  width?: number
  height?: number
}

export interface SvgInteractive {
  reconcile(graph: StateGraphData): void
  setLayout(id: LayoutId): void
  setView(view: RenderView): void
  setForceConfig(cfg: ForceConfig): void
  onEdgeClick(cb: (edgeId: string) => void): void
  onNodeClick(cb: (nodeId: string) => void): void
  addNode(node: StateNode, anchorId?: string): void
  addEdge(edge: StateEdge): void
  settle(maxTicks?: number): Positions
  positions(): Positions
  destroy(): void
}

export function mountSvgInteractive(container: SVGSVGElement, opts: SvgInteractiveOpts): SvgInteractive {
  const width = opts.width ?? DEFAULT_WIDTH
  const height = opts.height ?? DEFAULT_HEIGHT

  let graph: StateGraphData = opts.graph
  let layoutId: LayoutId = opts.initialLayout
  let nodes: SimNode[] = []
  let links: SimLink[] = []
  let handle: ForceHandle | null = null
  let currentForceConfig: ForceConfig = DEFAULT_FORCE_CONFIG
  let view: RenderView = {}
  let edgeClickCb: (id: string) => void = () => {}
  let nodeClickCb: (id: string) => void = () => {}

  const svg = d3.select(container)
  svg.selectAll('*').remove()
  svg.attr('viewBox', `0 0 ${width} ${height}`).attr('width', '100%')
  const defs = svg.append('defs')
  defs.append('marker')
    .attr('id', 'arrowhead')
    .attr('viewBox', '0 0 10 10').attr('refX', 9).attr('refY', 5)
    .attr('markerWidth', 6).attr('markerHeight', 6).attr('orient', 'auto-start-reverse')
    .append('path').attr('d', 'M 0 0 L 10 5 L 0 10 z').attr('fill', 'context-stroke')
  const g = svg.append('g')
  const edgesGroup = g.append('g').attr('class', 'edges')
  const nodesGroup = g.append('g').attr('class', 'nodes')
  svg.call(
    d3.zoom<SVGSVGElement, unknown>().scaleExtent([0.3, 4]).on('zoom', (ev) => g.attr('transform', ev.transform)),
  )

  let edgeEls: d3.Selection<SVGGElement, SimLink, SVGGElement, unknown>
  let nodeEls: d3.Selection<SVGGElement, SimNode, SVGGElement, unknown>

  function bindData() {
    edgeEls = edgesGroup.selectAll<SVGGElement, SimLink>('g.edge')
      .data(links, (d) => d.edge.id)
      .join(
        (enter) => {
          const e = enter.append('g').attr('class', 'edge')
          e.append('path').attr('class', classes.hitArea)
          e.append('path').attr('class', classes.edgePath).attr('stroke-width', 2).attr('marker-end', 'url(#arrowhead)').attr('pointer-events', 'none')
          e.append('text').attr('class', classes.edgeLabel)
          return e
        },
        (update) => update,
        (exit) => exit.remove(),
      )
    edgeEls.select<SVGPathElement>(`.${classes.edgePath}`).attr('stroke', (d) => edgeColor(d.height))
    edgeEls.select<SVGTextElement>(`.${classes.edgeLabel}`).attr('fill', (d) => edgeColor(d.height)).text((d) => d.displayLabel)
    edgeEls.select<SVGPathElement>(`.${classes.hitArea}`).on('click', (_ev, d) => { if (!view.readOnly) edgeClickCb(d.edge.id) })

    nodeEls = nodesGroup.selectAll<SVGGElement, SimNode>('g.node')
      .data(nodes, (d) => d.id)
      .join(
        (enter) => {
          const n = enter.append('g').attr('class', 'node')
          n.append('circle').attr('r', NODE_RADIUS).attr('fill', 'var(--mantine-color-body)').attr('stroke', 'var(--mantine-color-gray-5)').attr('stroke-width', 1.5)
          n.append('text').attr('class', classes.nodeLabel).text((d) => d.id)
          return n
        },
        (update) => update,
        (exit) => exit.remove(),
      )
    nodeEls.on('click', (_ev, d) => { if (!view.readOnly) nodeClickCb(d.id) })
    nodeEls.style('cursor', () => (view.readOnly ? null : 'pointer'))
  }

  function renderFrame() {
    const byId = new Map(nodes.map((n) => [n.id, n]))
    edgeEls.each(function (d) {
      const s = byId.get(nodeId(d.source))
      const t = byId.get(nodeId(d.target))
      const sx = s?.x ?? 0, sy = s?.y ?? 0, tx = t?.x ?? 0, ty = t?.y ?? 0
      const { d: pd, labelX, labelY } = edgePath(sx, sy, tx, ty, d.perpOffset, d.isSelfLoop)
      d3.select(this).select(`.${classes.edgePath}`).attr('d', pd)
      d3.select(this).select(`.${classes.hitArea}`).attr('d', pd)
      d3.select(this).select(`.${classes.edgeLabel}`).attr('x', labelX).attr('y', labelY)
    })
    nodeEls.attr('transform', (d) => `translate(${d.x ?? 0},${d.y ?? 0})`)
  }

  function applyView() {
    if (!edgeEls) return
    const edgePaths = edgeEls.select<SVGPathElement>(`.${classes.edgePath}`)
    const circles = nodeEls.select<SVGCircleElement>('circle')
    if (view.readOnly) {
      const hl = view.highlightEdgeIds ?? new Set<string>()
      edgePaths
        .classed(classes.selectedEdge, (d) => hl.has(d.edge.id))
        .classed(classes.nextEdge, () => false)
        .attr('stroke-width', (d) => (hl.has(d.edge.id) ? 3 : 1.5))
        .attr('opacity', (d) => (hl.has(d.edge.id) ? 1 : 0.2))
      circles.attr('stroke', 'var(--mantine-color-gray-5)').attr('stroke-width', 1.5)
      return
    }
    const selected = view.selectedEdgeIds ?? new Set<string>()
    const touched = view.touchedNodeIds ?? new Set<string>()
    const nextTarget = view.nextTargetId ?? null
    const hasSelection = touched.size > 0
    edgePaths
      .classed(classes.selectedEdge, (d) => selected.has(d.edge.id))
      .classed(classes.nextEdge, (d) => {
        if (!hasSelection || selected.has(d.edge.id)) return false
        return nodeId(d.source) === nextTarget
      })
      .attr('stroke-width', (d) => (selected.has(d.edge.id) ? 3.5 : 2))
      .attr('opacity', (d) => {
        if (!hasSelection) return 1
        if (selected.has(d.edge.id)) return 1
        if (nodeId(d.source) === nextTarget) return 1
        return 0.2
      })
    circles
      .attr('stroke', (d) => {
        if (d.id === nextTarget) return 'var(--mantine-color-blue-5)'
        if (touched.has(d.id)) return 'var(--mantine-color-blue-3)'
        return 'var(--mantine-color-gray-5)'
      })
      .attr('stroke-width', (d) => {
        if (d.id === nextTarget) return 2.5
        if (touched.has(d.id)) return 2
        return 1.5
      })
  }

  function attachDrag() {
    if (layoutId === 'force' && handle) {
      nodeEls.call(
        d3.drag<SVGGElement, SimNode>()
          .on('start', (ev, d) => { if (!ev.active) handle!.simulation.alphaTarget(0.3).restart(); d.fx = d.x; d.fy = d.y })
          .on('drag', (ev, d) => { d.fx = ev.x; d.fy = ev.y })
          .on('end', (ev, d) => { if (!ev.active) handle!.simulation.alphaTarget(0); d.fx = null; d.fy = null }),
      )
    } else {
      nodeEls.on('.drag', null)
    }
  }

  function place() {
    if (handle) { handle.stop(); handle = null }
    const layout = getLayout(layoutId)
    if (layout.kind === 'simulation') {
      handle = (layout as SimulationLayout).create(nodes, links, { width, height })
      handle.setConfig(currentForceConfig, 0)
      handle.onTick(renderFrame)
    } else {
      const positions = layout.compute(graph, { width, height })
      for (const n of nodes) { const p = positions[n.id]; if (p) { n.x = p.x; n.y = p.y } }
      renderFrame()
    }
    attachDrag()
  }

  function reconcile(nextGraph: StateGraphData) {
    graph = nextGraph
    links = buildLinks(graph)
    nodes = reconcileNodes(nodes, graph)
    bindData()
    if (handle) {
      handle.reconcile(nodes, links, 0.3)
      attachDrag()
    } else {
      const layout = getLayout(layoutId)
      if (layout.kind === 'static') {
        const positions = layout.compute(graph, { width, height })
        for (const n of nodes) { const p = positions[n.id]; if (p) { n.x = p.x; n.y = p.y } }
      }
      renderFrame()
    }
    applyView()
  }

  function setLayout(id: LayoutId) {
    if (id === layoutId) return
    layoutId = id
    place()
    applyView()
  }

  function setView(next: RenderView) {
    view = next
    nodeEls?.style('cursor', () => (view.readOnly ? null : 'pointer'))
    applyView()
  }

  function setForceConfig(cfg: ForceConfig) {
    currentForceConfig = cfg
    if (handle) handle.setConfig(cfg)
  }

  function addNode(node: StateNode, anchorId?: string) {
    if (nodes.some((n) => n.id === node.id)) return
    const anchor = anchorId ? nodes.find((n) => n.id === anchorId) : undefined
    const baseX = anchor?.x ?? width / 2
    const baseY = anchor?.y ?? height / 2
    const sn: SimNode = { id: node.id, x: baseX + jitterVal(), y: baseY + jitterVal() }
    graph = { nodes: [...graph.nodes, node], edges: graph.edges }
    nodes = [...nodes, sn]
    bindData()
    if (handle) { handle.addNode(sn); handle.simulation.alpha(0.3).restart(); attachDrag() } else { renderFrame() }
    applyView()
  }

  function addEdge(edge: StateEdge) {
    if (links.some((l) => l.edge.id === edge.id)) return
    graph = { nodes: graph.nodes, edges: [...graph.edges, edge] }
    links = buildLinks(graph)
    bindData()
    if (handle) { handle.reconcile(nodes, links, 0.3); attachDrag() } else { renderFrame() }
    applyView()
  }

  function settle(maxTicks = 300): Positions {
    if (handle) return handle.settle(maxTicks)
    return positions()
  }

  function positions(): Positions {
    const p: Positions = {}
    for (const n of nodes) p[n.id] = { x: n.x ?? 0, y: n.y ?? 0 }
    return p
  }

  function destroy() {
    if (handle) { handle.stop(); handle = null }
    svg.on('.zoom', null)
    svg.selectAll('*').remove()
  }

  // initial mount
  links = buildLinks(graph)
  nodes = reconcileNodes([], graph)
  bindData()
  place()
  applyView()

  return {
    reconcile,
    setLayout,
    setView,
    setForceConfig,
    onEdgeClick: (cb) => { edgeClickCb = cb },
    onNodeClick: (cb) => { nodeClickCb = cb },
    addNode,
    addEdge,
    settle,
    positions,
    destroy,
  }
}
