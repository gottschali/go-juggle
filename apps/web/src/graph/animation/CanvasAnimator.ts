import {
  canvasEdgeColor,
  canvasEdgeColors,
  edgePath,
  LOOP_SLOT_ANGLE,
  NODE_RADIUS,
} from '../renderers/edgePath'
import { buildLinks } from '../renderers/reconcile'
import type { Positions } from '../layouts/types'
import type { PatternWalk, StateGraphData } from '../../lib/siteswapStateGraph'
import { canvasAnimationColors } from '../../colors'

const COLOR_TOKEN = canvasAnimationColors.token
const COLOR_NODE_STROKE = canvasAnimationColors.nodeStroke
const COLOR_NODE_FILL = canvasAnimationColors.nodeFill
const COLOR_NODE_VISITED_STROKE = canvasAnimationColors.visitedStroke
const COLOR_NODE_VISITED_FILL = canvasAnimationColors.visitedFill
const COLOR_NODE_ACTIVE_STROKE = canvasAnimationColors.activeStroke
const COLOR_NODE_ACTIVE_FILL = canvasAnimationColors.activeFill
const COLOR_LABEL = canvasAnimationColors.label
const TOKEN_RADIUS = 5
const DIM_OPACITY = 0.25

export interface FrameState {
  currentStep: number
  progress: number
}

/** Given elapsed seconds into the walk, which step is active and how far through it. */
export function computeFrameState(
  t: number,
  secondsPerThrow: number,
  totalSteps: number,
): FrameState {
  if (totalSteps <= 0) return { currentStep: 0, progress: 0 }
  const raw = t / secondsPerThrow
  const currentStep = Math.min(Math.floor(raw), totalSteps - 1)
  const progress = Math.max(0, Math.min(1, raw - currentStep))
  return { currentStep, progress }
}

export interface FitTransform {
  scale: number
  offsetX: number
  offsetY: number
}

/**
 * Computes a uniform scale + translate so every node (plus a margin) fits
 * within width x height. Only ever shrinks (scale capped at 1), so small
 * graphs keep their natural settled size and position - this exists to stop
 * larger graphs' settled layout from being clipped by the fixed canvas.
 */
export function computeFitTransform(
  positions: Positions,
  nodeIds: string[],
  width: number,
  height: number,
  margin = NODE_RADIUS + 12,
): FitTransform {
  const pts = nodeIds.map((id) => positions[id]).filter((p): p is { x: number; y: number } => !!p)
  if (pts.length === 0) return { scale: 1, offsetX: 0, offsetY: 0 }

  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity
  for (const p of pts) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
  }
  const bboxWidth = Math.max(maxX - minX, 1)
  const bboxHeight = Math.max(maxY - minY, 1)
  const availableWidth = Math.max(width - margin * 2, 1)
  const availableHeight = Math.max(height - margin * 2, 1)
  const scale = Math.min(availableWidth / bboxWidth, availableHeight / bboxHeight, 1)

  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  return { scale, offsetX: width / 2 - cx * scale, offsetY: height / 2 - cy * scale }
}

function arrowhead(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  color: string,
) {
  const dx = tx - sx,
    dy = ty - sy
  const len = Math.sqrt(dx * dx + dy * dy) || 1
  const ux = dx / len,
    uy = dy / len
  const x = tx - ux * (NODE_RADIUS + 3)
  const y = ty - uy * (NODE_RADIUS + 3)
  const angle = Math.atan2(uy, ux)
  const size = 7
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(-size, size * 0.55)
  ctx.lineTo(-size, -size * 0.55)
  ctx.closePath()
  ctx.globalAlpha = 1
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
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
    // A node's further loops are turned around it, as selfLoopPath draws them.
    const dx = r * Math.cos(angle)
    const dy = -NODE_RADIUS - 10 + r * Math.sin(angle)
    const turn = edge.perpOffset * LOOP_SLOT_ANGLE
    return {
      x: edge.sx + dx * Math.cos(turn) - dy * Math.sin(turn),
      y: edge.sy + dx * Math.sin(turn) + dy * Math.cos(turn),
    }
  }
  if (edge.perpOffset === 0) {
    return {
      x: edge.sx + (edge.tx - edge.sx) * progress,
      y: edge.sy + (edge.ty - edge.sy) * progress,
    }
  }
  const dx = edge.tx - edge.sx,
    dy = edge.ty - edge.sy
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

/**
 * Renders one frame: the full graph fit to the canvas (never clipped),
 * unwalked edges dim, walked edges at full color with a label + arrowhead,
 * a token moving along the current edge, and visited nodes filled to mark
 * where the walk has already been.
 */
export function drawFrame(opts: DrawFrameOpts): void {
  const { ctx, graph, positions, walk, t, secondsPerThrow, width, height } = opts
  ctx.clearRect(0, 0, width, height)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  const { scale, offsetX, offsetY } = computeFitTransform(
    positions,
    graph.nodes.map((n) => n.id),
    width,
    height,
  )

  ctx.save()
  ctx.translate(offsetX, offsetY)
  ctx.scale(scale, scale)
  ctx.font = '11px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  const links = buildLinks(graph)
  const { currentStep, progress } = computeFrameState(t, secondsPerThrow, walk.edgeIds.length)
  const currentEdgeId = walk.edgeIds[currentStep]
  const traversedIds = new Set(walk.edgeIds.slice(0, currentStep))
  const activeNodeId = walk.stateIds[currentStep] ?? walk.stateIds[0]
  const visitedNodeIds = new Set(walk.stateIds.slice(0, currentStep + 1))

  let currentGeometry: EdgeGeometry | null = null

  for (const link of links) {
    const s = positions[link.edge.source]
    const targetPos = positions[link.edge.target]
    if (!s || !targetPos) continue
    const { d, labelX, labelY } = edgePath(
      s.x,
      s.y,
      targetPos.x,
      targetPos.y,
      link.perpOffset,
      link.isSelfLoop,
    )
    const path = new Path2D(d)
    const isTraversed = traversedIds.has(link.edge.id)
    const isCurrent = link.edge.id === currentEdgeId
    const isActive = isTraversed || isCurrent
    const color = canvasEdgeColor(link.height)

    ctx.globalAlpha = isActive ? 1 : DIM_OPACITY
    const colors = canvasEdgeColors(link.heights)
    if (colors.length > 1 && !link.isSelfLoop) {
      // Blend the edge's throws from source to target.
      const gradient = ctx.createLinearGradient(s.x, s.y, targetPos.x, targetPos.y)
      colors.forEach((c, i) => gradient.addColorStop(i / (colors.length - 1), c))
      ctx.strokeStyle = gradient
    } else {
      ctx.strokeStyle = color
    }
    ctx.lineWidth = isCurrent ? 4 : isTraversed ? 3 : 1.5
    ctx.stroke(path)

    if (isActive) {
      if (!link.isSelfLoop) arrowhead(ctx, s.x, s.y, targetPos.x, targetPos.y, color)
      ctx.globalAlpha = 1
      ctx.fillStyle = color
      ctx.fillText(link.displayLabel, labelX, labelY)
    }

    if (isCurrent) {
      currentGeometry = {
        sx: s.x,
        sy: s.y,
        tx: targetPos.x,
        ty: targetPos.y,
        perpOffset: link.perpOffset,
        isSelfLoop: link.isSelfLoop,
      }
    }
  }
  ctx.globalAlpha = 1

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
    const isVisited = !isActive && visitedNodeIds.has(node.id)
    ctx.beginPath()
    ctx.arc(p.x, p.y, NODE_RADIUS, 0, Math.PI * 2)
    ctx.fillStyle = isActive
      ? COLOR_NODE_ACTIVE_FILL
      : isVisited
        ? COLOR_NODE_VISITED_FILL
        : COLOR_NODE_FILL
    ctx.fill()
    ctx.strokeStyle = isActive
      ? COLOR_NODE_ACTIVE_STROKE
      : isVisited
        ? COLOR_NODE_VISITED_STROKE
        : COLOR_NODE_STROKE
    ctx.lineWidth = isActive ? 2.5 : isVisited ? 2 : 1.5
    ctx.stroke()
    ctx.fillStyle = isActive ? canvasAnimationColors.activeLabel : COLOR_LABEL
    ctx.fillText(node.label ?? node.id, p.x, p.y)
  }

  ctx.restore()
}
