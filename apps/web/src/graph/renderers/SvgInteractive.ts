import { drag } from 'd3-drag'
import { select, type Selection } from 'd3-selection'
import { zoom, zoomIdentity } from 'd3-zoom'
import { DEFAULT_FORCE_CONFIG, type ForceConfig } from '../expert/ForceConfig'
import { getLayout } from '../layouts/registry'
import type {
  ForceHandle,
  LayoutId,
  Positions,
  SimLink,
  SimNode,
  SimulationLayout,
} from '../layouts/types'
import type { StateEdge, StateGraphData, StateNode } from '../../lib/siteswapStateGraph'
import { buildLinks, reconcileNodes } from './reconcile'
import { edgeColor, edgeColors, edgePath, NODE_RADIUS } from './edgePath'
import classes from '../../components/SiteswapStateGraph.module.css'
import { graphNodeColors, themeVar } from '../../colors'
import i18next from 'i18next'

const DEFAULT_WIDTH = 640
const DEFAULT_HEIGHT = 480
const JITTER = 15
let rendererCount = 0

function nodeId(n: SimNode | string): string {
  return typeof n === 'string' ? n : n.id
}
function jitterVal(): number {
  return (Math.random() - 0.5) * 2 * JITTER
}

export interface RenderView {
  readOnly?: boolean
  highlightEdgeIds?: Set<string>
  /** States to point out in the read-only view (e.g. picked from a list of states). */
  highlightNodeIds?: Set<string>
  /** Read-only view: clicking a state still reports it, to pick states from the drawing. */
  pickNodes?: boolean
  /** Read-only view: edges and states drawn dimly as visited, below the highlighted ones. */
  dimEdgeIds?: Set<string>
  dimNodeIds?: Set<string>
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
  /** Lays the graph out again for a new drawing size, e.g. the container was resized. */
  setSize(width: number, height: number): void
  onEdgeClick(cb: (edgeId: string) => void): void
  onNodeClick(cb: (nodeId: string) => void): void
  addNode(node: StateNode, anchorId?: string): void
  addEdge(edge: StateEdge): void
  settle(maxTicks?: number): Positions
  positions(): Positions
  destroy(): void
}

export function mountSvgInteractive(
  container: SVGSVGElement,
  opts: SvgInteractiveOpts,
): SvgInteractive {
  let width = opts.width ?? DEFAULT_WIDTH
  let height = opts.height ?? DEFAULT_HEIGHT

  let graph: StateGraphData = opts.graph
  let layoutId: LayoutId = opts.initialLayout
  let nodes: SimNode[] = []
  let links: SimLink[] = []
  let handle: ForceHandle | null = null
  let currentForceConfig: ForceConfig = DEFAULT_FORCE_CONFIG
  let view: RenderView = {}
  let edgeClickCb: (id: string) => void = () => {}
  let nodeClickCb: (id: string) => void = () => {}

  const svg = select(container)
  svg.selectAll('*').remove()
  svg.attr('viewBox', `0 0 ${width} ${height}`).attr('width', '100%')
  const defs = svg.append('defs')
  const gradientPrefix = `edge-gradient-${rendererCount++}-`
  // One gradient per edge of several throws, from the throw's state to the next.
  const gradients = new Map<string, SVGLinearGradientElement>()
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
    .attr('d', i18next.t('shared.m0L105L010Z', 'M 0 0 L 10 5 L 0 10 z'))
    .attr('fill', 'context-stroke')
  const g = svg.append('g')
  const edgesGroup = g.append('g').attr('class', 'edges')
  const nodesGroup = g.append('g').attr('class', 'nodes')
  // Until the user zooms or pans, the view fits the graph as a new layout
  // settles; after that it is theirs.
  let userZoomed = false
  let fitting = true
  const zoomBehavior = zoom<SVGSVGElement, unknown>()
    .scaleExtent([0.3, 4])
    .on('zoom', (ev) => {
      if (ev.sourceEvent) userZoomed = true
      g.attr('transform', ev.transform)
    })
  svg.call(zoomBehavior)

  /** Zooms so every node shows, at most a little larger than life. */
  function fitToView() {
    if (userZoomed || nodes.length === 0) return
    const pad = NODE_RADIUS + 8
    const xs = nodes.map((n) => n.x ?? 0)
    const ys = nodes.map((n) => n.y ?? 0)
    const [minX, maxX] = [Math.min(...xs) - pad, Math.max(...xs) + pad]
    const [minY, maxY] = [Math.min(...ys) - pad, Math.max(...ys) + pad]
    const scale = Math.min(1.4, width / (maxX - minX), height / (maxY - minY))
    svg.call(
      zoomBehavior.transform,
      zoomIdentity
        .translate((width - scale * (minX + maxX)) / 2, (height - scale * (minY + maxY)) / 2)
        .scale(scale),
    )
  }

  let edgeEls: Selection<SVGGElement, SimLink, SVGGElement, unknown>
  let nodeEls: Selection<SVGGElement, SimNode, SVGGElement, unknown>

  /**
   * A sync pair or multiplex edge throws several heights, each with its
   * color; one color would be the highest throw's alone, and nearly every
   * edge of those graphs the same. Its stroke blends them from source to
   * target instead (a self loop has no direction and keeps one color).
   */
  function syncGradients() {
    const wanted = new Map<string, string[]>()
    for (const link of links) {
      const colors = edgeColors(link.heights)
      if (colors.length > 1 && !link.isSelfLoop) wanted.set(link.edge.id, colors)
    }
    for (const [id, gradient] of gradients) {
      if (!wanted.has(id)) {
        gradient.remove()
        gradients.delete(id)
      }
    }
    for (const [id, colors] of wanted) {
      let gradient = gradients.get(id)
      if (!gradient) {
        gradient = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient')
        gradient.id = `${gradientPrefix}${gradients.size}-${id.replace(/[^A-Za-z0-9]/g, '_')}`
        gradient.setAttribute('gradientUnits', 'userSpaceOnUse')
        defs.node()!.appendChild(gradient)
        gradients.set(id, gradient)
      }
      gradient.replaceChildren(
        ...colors.map((color, i) => {
          const stop = document.createElementNS('http://www.w3.org/2000/svg', 'stop')
          stop.setAttribute('offset', String(i / (colors.length - 1)))
          stop.style.stopColor = color
          return stop
        }),
      )
    }
  }

  function bindData() {
    edgeEls = edgesGroup
      .selectAll<SVGGElement, SimLink>('g.edge')
      .data(links, (d) => d.edge.id)
      .join(
        (enter) => {
          const e = enter.append('g').attr('class', 'edge')
          e.append('path').attr('class', classes.hitArea)
          e.append('path')
            .attr('class', classes.edgePath)
            .attr('stroke-width', 2)
            .attr('marker-end', 'url(#arrowhead)')
            .attr('pointer-events', 'none')
          e.append('text').attr('class', classes.edgeLabel)
          return e
        },
        (update) => update,
        (exit) => exit.remove(),
      )
    syncGradients()
    edgeEls.select<SVGPathElement>(`.${classes.edgePath}`).attr('stroke', (d) => {
      const gradient = gradients.get(d.edge.id)
      return gradient ? `url(#${gradient.id})` : edgeColor(d.height)
    })
    edgeEls
      .select<SVGTextElement>(`.${classes.edgeLabel}`)
      .attr('fill', (d) => edgeColor(d.height))
      .text((d) => d.displayLabel)
    edgeEls.select<SVGPathElement>(`.${classes.hitArea}`).on('click', (_ev, d) => {
      if (!view.readOnly) edgeClickCb(d.edge.id)
    })

    nodeEls = nodesGroup
      .selectAll<SVGGElement, SimNode>('g.node')
      .data(nodes, (d) => d.id)
      .join(
        (enter) => {
          const n = enter.append('g').attr('class', 'node')
          n.append('circle')
            .attr('r', NODE_RADIUS)
            .attr('fill', 'var(--mantine-color-body)')
            .attr('stroke', themeVar(graphNodeColors.rest))
            .attr('stroke-width', 1.5)
          n.append('text')
            .attr('class', classes.nodeLabel)
            .text((d) => d.id)
          return n
        },
        (update) => update,
        (exit) => exit.remove(),
      )
    nodeEls.on('click', (_ev, d) => {
      if (!view.readOnly || view.pickNodes) nodeClickCb(d.id)
    })
  }

  function renderFrame() {
    const byId = new Map(nodes.map((n) => [n.id, n]))
    edgeEls.each(function (d) {
      const s = byId.get(nodeId(d.source))
      const t = byId.get(nodeId(d.target))
      const sx = s?.x ?? 0,
        sy = s?.y ?? 0,
        tx = t?.x ?? 0,
        ty = t?.y ?? 0
      const { d: pd, labelX, labelY } = edgePath(sx, sy, tx, ty, d.perpOffset, d.isSelfLoop)
      const gradient = gradients.get(d.edge.id)
      if (gradient) {
        gradient.setAttribute('x1', String(sx))
        gradient.setAttribute('y1', String(sy))
        gradient.setAttribute('x2', String(tx))
        gradient.setAttribute('y2', String(ty))
      }
      select(this).select(`.${classes.edgePath}`).attr('d', pd)
      select(this).select(`.${classes.hitArea}`).attr('d', pd)
      select(this).select(`.${classes.edgeLabel}`).attr('x', labelX).attr('y', labelY)
    })
    nodeEls.attr('transform', (d) => `translate(${d.x ?? 0},${d.y ?? 0})`)
  }

  function applyView() {
    if (!edgeEls) return
    const edgePaths = edgeEls.select<SVGPathElement>(`.${classes.edgePath}`)
    const circles = nodeEls.select<SVGCircleElement>('circle')
    nodeEls.style('cursor', () => (view.readOnly && !view.pickNodes ? null : 'pointer'))
    if (view.readOnly) {
      const hl = view.highlightEdgeIds ?? new Set<string>()
      const dimEdges = view.dimEdgeIds ?? new Set<string>()
      const dimNodes = view.dimNodeIds ?? new Set<string>()
      edgePaths
        .classed(classes.selectedEdge, (d) => hl.has(d.edge.id))
        .classed(classes.nextEdge, () => false)
        .attr('stroke-width', (d) => (hl.has(d.edge.id) ? 3 : dimEdges.has(d.edge.id) ? 2.2 : 1.5))
        .attr('opacity', (d) => (hl.has(d.edge.id) ? 1 : dimEdges.has(d.edge.id) ? 0.6 : 0.2))
      const hlNodes = view.highlightNodeIds ?? new Set<string>()
      circles
        .classed(classes.highlightNode, (d) => hlNodes.has(d.id))
        .attr('stroke', (d) =>
          themeVar(
            hlNodes.has(d.id)
              ? graphNodeColors.next
              : dimNodes.has(d.id)
                ? graphNodeColors.touched
                : graphNodeColors.rest,
          ),
        )
        // The glow (drop-shadow in currentColor) takes the stroke's color.
        .style('color', (d) =>
          themeVar(hlNodes.has(d.id) ? graphNodeColors.next : graphNodeColors.rest),
        )
        .attr('stroke-width', (d) => (hlNodes.has(d.id) ? 3.5 : dimNodes.has(d.id) ? 2.5 : 1.5))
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
      .classed(classes.highlightNode, false)
      .attr('stroke', (d) => {
        if (d.id === nextTarget) return themeVar(graphNodeColors.next)
        if (touched.has(d.id)) return themeVar(graphNodeColors.touched)
        return themeVar(graphNodeColors.rest)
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
        drag<SVGGElement, SimNode>()
          .on('start', (ev, d) => {
            if (!ev.active) handle!.simulation.alphaTarget(0.3).restart()
            d.fx = d.x
            d.fy = d.y
          })
          .on('drag', (ev, d) => {
            d.fx = ev.x
            d.fy = ev.y
          })
          .on('end', (ev, d) => {
            if (!ev.active) handle!.simulation.alphaTarget(0)
            d.fx = null
            d.fy = null
          }),
      )
    } else {
      nodeEls.on('.drag', null)
    }
  }

  function place() {
    if (handle) {
      handle.stop()
      handle = null
    }
    const layout = getLayout(layoutId)
    fitting = true
    if (layout.kind === 'simulation') {
      handle = (layout as SimulationLayout).create(nodes, links, { width, height })
      handle.setConfig(currentForceConfig, 0)
      handle.onTick(() => {
        renderFrame()
        if (fitting) fitToView()
      })
      // Settled: stop following it, so dragging a node later does not move the view.
      handle.simulation.on('end.fit', () => {
        fitting = false
      })
    } else {
      const positions = layout.compute(graph, { width, height })
      for (const n of nodes) {
        const p = positions[n.id]
        if (p) {
          n.x = p.x
          n.y = p.y
        }
      }
      renderFrame()
      fitToView()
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
        for (const n of nodes) {
          const p = positions[n.id]
          if (p) {
            n.x = p.x
            n.y = p.y
          }
        }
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

  function setSize(nextWidth: number, nextHeight: number) {
    if (nextWidth === width && nextHeight === height) return
    width = nextWidth
    height = nextHeight
    svg.attr('viewBox', `0 0 ${width} ${height}`)
    place()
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
    if (handle) {
      handle.addNode(sn)
      handle.simulation.alpha(0.3).restart()
      attachDrag()
    } else {
      renderFrame()
    }
    applyView()
  }

  function addEdge(edge: StateEdge) {
    if (links.some((l) => l.edge.id === edge.id)) return
    graph = { nodes: graph.nodes, edges: [...graph.edges, edge] }
    links = buildLinks(graph)
    bindData()
    if (handle) {
      handle.reconcile(nodes, links, 0.3)
      attachDrag()
    } else {
      renderFrame()
    }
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
    if (handle) {
      handle.stop()
      handle = null
    }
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
    setSize,
    onEdgeClick: (cb) => {
      edgeClickCb = cb
    },
    onNodeClick: (cb) => {
      nodeClickCb = cb
    },
    addNode,
    addEdge,
    settle,
    positions,
    destroy,
  }
}
