import {
  forceCenter,
  type ForceCollide,
  forceCollide,
  forceLink,
  type ForceLink,
  type ForceManyBody,
  forceManyBody,
  forceSimulation,
  type ForceX,
  forceX,
  forceY,
  type ForceY,
} from 'd3-force'
import { DEFAULT_FORCE_CONFIG, type ForceConfig } from '../expert/ForceConfig'
import type { ForceHandle, Positions, SimLink, SimNode, SimulationLayout, SizeOpts } from './types'

function createForce(nodes: SimNode[], links: SimLink[], opts: SizeOpts): ForceHandle {
  const { width, height } = opts

  const linkForce = forceLink<SimNode, SimLink>(links)
    .id((d) => d.id)
    .distance(DEFAULT_FORCE_CONFIG.linkDistance)
  // Capture d3's adaptive per-node-degree default BEFORE any override, so setConfig can later
  // apply linkStrength as a multiplier on top of it (a flat override would break the "no
  // behavior change" guarantee for any node whose degree != 1).
  const defaultLinkStrength = linkForce.strength()

  const simulation = forceSimulation<SimNode, SimLink>(nodes)
    .force('link', linkForce)
    .force('charge', forceManyBody().strength(DEFAULT_FORCE_CONFIG.chargeStrength))
    .force('center', forceCenter(width / 2, height / 2))
    .force('collision', forceCollide(DEFAULT_FORCE_CONFIG.collisionRadius))
    .force('x', forceX(width / 2).strength(DEFAULT_FORCE_CONFIG.centerStrength))
    .force('y', forceY(height / 2).strength(DEFAULT_FORCE_CONFIG.centerStrength))
    .alphaDecay(DEFAULT_FORCE_CONFIG.alphaDecay)
    .velocityDecay(DEFAULT_FORCE_CONFIG.velocityDecay)

  const snapshot = (): Positions => {
    const p: Positions = {}
    for (const n of simulation.nodes()) p[n.id] = { x: n.x ?? 0, y: n.y ?? 0 }
    return p
  }

  return {
    simulation,
    nodes,
    onTick: (cb) => {
      simulation.on('tick', cb)
    },
    reconcile: (nextNodes, nextLinks, reheat = 0.3) => {
      simulation.nodes(nextNodes)
      const lf = simulation.force('link') as ForceLink<SimNode, SimLink> | undefined
      lf?.links(nextLinks)
      simulation.alpha(reheat).restart()
    },
    addNode: (node) => {
      simulation.nodes([...simulation.nodes(), node])
    },
    addEdge: (link) => {
      const lf = simulation.force('link') as ForceLink<SimNode, SimLink> | undefined
      if (lf) lf.links([...lf.links(), link])
    },
    settle: (maxTicks = 300) => {
      simulation.stop()
      simulation.alpha(1)
      for (let i = 0; i < maxTicks; i++) simulation.tick()
      return snapshot()
    },
    positions: snapshot,
    setConfig: (cfg: ForceConfig, reheat = 0.3) => {
      const lf = simulation.force('link') as ForceLink<SimNode, SimLink> | undefined
      lf
        ?.distance(cfg.linkDistance)
        .strength((l, i, ls) => defaultLinkStrength(l, i, ls) * cfg.linkStrength)
      const chargeF = simulation.force('charge') as ForceManyBody<SimNode> | undefined
      chargeF?.strength(cfg.chargeStrength)
      const collideF = simulation.force('collision') as ForceCollide<SimNode> | undefined
      collideF?.radius(cfg.collisionRadius)
      const xF = simulation.force('x') as ForceX<SimNode> | undefined
      xF?.strength(cfg.centerStrength)
      const yF = simulation.force('y') as ForceY<SimNode> | undefined
      yF?.strength(cfg.centerStrength)
      simulation.alphaDecay(cfg.alphaDecay).velocityDecay(cfg.velocityDecay)
      if (reheat > 0) simulation.alpha(reheat).restart()
    },
    stop: () => {
      simulation.stop()
    },
  }
}

export const forceLayout: SimulationLayout = {
  id: 'force',
  kind: 'simulation',
  capabilities: { interactive: true, incremental: true, settleable: true },
  create: createForce,
}
