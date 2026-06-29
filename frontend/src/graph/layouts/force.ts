import * as d3 from 'd3'
import type { ForceHandle, SimLink, SimNode, SimulationLayout, SizeOpts } from './types'

const LINK_DISTANCE = 120
const CHARGE_STRENGTH = -500
const COLLISION_RADIUS = 50 // NODE_RADIUS (20) * 2.5
const CENTER_STRENGTH = 0.04

function createForce(nodes: SimNode[], links: SimLink[], opts: SizeOpts): ForceHandle {
  const { width, height } = opts
  const simulation = d3
    .forceSimulation<SimNode, SimLink>(nodes)
    .force('link', d3.forceLink<SimNode, SimLink>(links).id((d) => d.id).distance(LINK_DISTANCE))
    .force('charge', d3.forceManyBody().strength(CHARGE_STRENGTH))
    .force('center', d3.forceCenter(width / 2, height / 2))
    .force('collision', d3.forceCollide(COLLISION_RADIUS))
    .force('x', d3.forceX(width / 2).strength(CENTER_STRENGTH))
    .force('y', d3.forceY(height / 2).strength(CENTER_STRENGTH))

  return {
    simulation,
    nodes,
    onTick: (cb) => { simulation.on('tick', cb) },
    stop: () => { simulation.stop() },
  }
}

export const forceLayout: SimulationLayout = {
  id: 'force',
  kind: 'simulation',
  capabilities: { interactive: true, incremental: true, settleable: true },
  create: createForce,
}
