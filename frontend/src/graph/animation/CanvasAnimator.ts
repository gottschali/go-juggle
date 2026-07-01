import { edgePath, NODE_RADIUS } from '../renderers/edgePath'
import { buildLinks } from '../renderers/reconcile'
import type { Positions } from '../layouts/types'
import type { PatternWalk, StateGraphData } from '../../lib/siteswapStateGraph'

const COLOR_EDGE_DIM = 'rgba(100, 116, 139, 0.35)'
const COLOR_EDGE_TRAVERSED = '#2b8a3e'
const COLOR_EDGE_CURRENT = '#e8590c'
const COLOR_TOKEN = '#e8590c'
const COLOR_NODE_STROKE = '#495057'
const COLOR_NODE_ACTIVE_STROKE = '#e8590c'
const COLOR_NODE_FILL = '#ffffff'
const COLOR_LABEL = '#212529'
const TOKEN_RADIUS = 5

export interface FrameState {
  currentStep: number
  progress: number
}

/** Given elapsed seconds into the walk, which step is active and how far through it. */
export function computeFrameState(t: number, secondsPerThrow: number, totalSteps: number): FrameState {
  if (totalSteps <= 0) return { currentStep: 0, progress: 0 }
  const raw = t / secondsPerThrow
  const currentStep = Math.min(Math.floor(raw), totalSteps - 1)
  const progress = Math.max(0, Math.min(1, raw - currentStep))
  return { currentStep, progress }
}

interface EdgeGeometry {
  sx: number
  sy: number
  tx: number
  ty: number
  perpOffset: number
  isSelfLoop: boolean
}

function pointAlongEdge(edge: EdgeGeometry, progress: number): { x: number; y: number } {
  if (edge.isSelfLoop) {
    const angle = -Math.PI / 2 + progress * Math.PI * 2
    const r = NODE_RADIUS + 18
    return { x: edge.sx + r * Math.cos(angle), y: edge.sy - NODE_RADIUS - 10 + r * Math.sin(angle) }
  }
  if (edge.perpOffset === 0) {
    return { x: edge.sx + (edge.tx - edge.sx) * progress, y: edge.sy + (edge.ty - edge.sy) * progress }
  }
  const dx = edge.tx - edge.sx, dy = edge.ty - edge.sy
  const len = Math.sqrt(dx * dx + dy * dy) || 1
  const cpx = (edge.sx + edge.tx) / 2 + (-dy / len) * edge.perpOffset
  const cpy = (edge.sy + edge.ty) / 2 + (dx / len) * edge.perpOffset
  const u = 1 - progress
  return {
    x: u * u * edge.sx + 2 * u * progress * cpx + progress * progress * edge.tx,
    y: u * u * edge.sy + 2 * u * progress * cpy + progress * progress * edge.ty,
  }
}

export interface DrawFrameOpts {
  ctx: CanvasRenderingContext2D
  graph: StateGraphData
  positions: Positions
  walk: PatternWalk
  t: number
  secondsPerThrow: number
  width: number
  height: number
}

/** Renders one frame: dim/traversed/current edges, a moving token, and all nodes. */
export function drawFrame(opts: DrawFrameOpts): void {
  const { ctx, graph, positions, walk, t, secondsPerThrow, width, height } = opts
  ctx.clearRect(0, 0, width, height)
  ctx.font = '11px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  const links = buildLinks(graph)
  const { currentStep, progress } = computeFrameState(t, secondsPerThrow, walk.edgeIds.length)
  const currentEdgeId = walk.edgeIds[currentStep]
  const traversedIds = new Set(walk.edgeIds.slice(0, currentStep))
  const activeNodeId = walk.stateIds[currentStep] ?? walk.stateIds[0]

  let currentGeometry: EdgeGeometry | null = null

  for (const link of links) {
    const s = positions[link.edge.source]
    const targetPos = positions[link.edge.target]
    if (!s || !targetPos) continue
    const { d } = edgePath(s.x, s.y, targetPos.x, targetPos.y, link.perpOffset, link.isSelfLoop)
    const path = new Path2D(d)
    const isTraversed = traversedIds.has(link.edge.id)
    const isCurrent = link.edge.id === currentEdgeId
    ctx.strokeStyle = isCurrent ? COLOR_EDGE_CURRENT : isTraversed ? COLOR_EDGE_TRAVERSED : COLOR_EDGE_DIM
    ctx.lineWidth = isCurrent || isTraversed ? 3.5 : 2
    ctx.stroke(path)
    if (isCurrent) {
      currentGeometry = {
        sx: s.x, sy: s.y, tx: targetPos.x, ty: targetPos.y,
        perpOffset: link.perpOffset, isSelfLoop: link.isSelfLoop,
      }
    }
  }

  if (currentGeometry) {
    const pos = pointAlongEdge(currentGeometry, progress)
    ctx.fillStyle = COLOR_TOKEN
    ctx.beginPath()
    ctx.arc(pos.x, pos.y, TOKEN_RADIUS, 0, Math.PI * 2)
    ctx.fill()
  }

  for (const node of graph.nodes) {
    const p = positions[node.id]
    if (!p) continue
    const isActive = node.id === activeNodeId
    ctx.beginPath()
    ctx.arc(p.x, p.y, NODE_RADIUS, 0, Math.PI * 2)
    ctx.fillStyle = COLOR_NODE_FILL
    ctx.fill()
    ctx.strokeStyle = isActive ? COLOR_NODE_ACTIVE_STROKE : COLOR_NODE_STROKE
    ctx.lineWidth = isActive ? 2.5 : 1.5
    ctx.stroke()
    ctx.fillStyle = COLOR_LABEL
    ctx.fillText(node.label ?? node.id, p.x, p.y)
  }
}
