import { drag } from 'd3-drag'
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force'
import { select } from 'd3-selection'
import { zoom, zoomIdentity } from 'd3-zoom'
import { Box, Chip, Group, Loader, Modal, SegmentedControl, Stack, Text } from '@mantine/core'
import { useElementSize } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { trickQueries } from '../api/tricks'
import type { ReferenceKind } from '../api/types'
import { straightPath } from '../graph/renderers/edgePath'
import { truncate } from '../lib/text'
import { layoutTrickGraph, type TrickGraphLink, type TrickGraphNode } from '../lib/trickGraph'
import { referenceColors, sharedTrickColor, themeVar } from '../colors'
import { ErrorAlert } from './ErrorAlert'
import { useTranslation } from 'react-i18next'
import { entityName } from '../lib/entityName'

/**
 * The drawing's height for a given width: landscape on a wide screen, and
 * portrait on a phone, where the screen is tall and narrow. Laid out at its
 * real size, the graph keeps its labels readable instead of being drawn for
 * a desktop and scaled down to a third.
 */
const graphHeight = (width: number) =>
  Math.round(width < 600 ? Math.min(width * 1.4, 560) : Math.min(width * 0.65, 620))
const NODE_RADIUS = 7

const kindStyles: Record<ReferenceKind, { label: string; color: string; dash?: string }> = {
  prerequisite: { label: 'Prerequisites', color: themeVar(referenceColors.prerequisite) },
  variation: { label: 'Variations', color: themeVar(referenceColors.variation), dash: '6 4' },
  related: { label: 'Related', color: themeVar(referenceColors.related), dash: '2 4' },
}
const allKinds = Object.keys(kindStyles) as ReferenceKind[]

type SimNode = TrickGraphNode & SimulationNodeDatum
type SimLink = Omit<TrickGraphLink, 'source' | 'target'> & SimulationLinkDatum<SimNode>

/** The relations drawn with d3's force layout: drag nodes around, zoom and pan, click a trick to open it. */
function TrickGraphView({
  nodes,
  links,
  onPick,
}: {
  nodes: TrickGraphNode[]
  links: TrickGraphLink[]
  onPick: (id: string) => void
}) {
  const svgRef = useRef<SVGSVGElement>(null)
  const { ref: boxRef, width } = useElementSize()
  const height = graphHeight(width)
  // Clicks read the latest onPick without redrawing the graph for a new one.
  const pickRef = useRef(onPick)
  useEffect(() => {
    pickRef.current = onPick
  })

  useEffect(() => {
    // Not measured yet: lay out once the box has a width.
    if (width === 0) return
    const svg = select(svgRef.current!)
    svg.selectAll('*').remove()
    const simNodes: SimNode[] = nodes.map((n) => ({ ...n }))
    const simLinks: SimLink[] = links.map((l) => ({ ...l }))

    const defs = svg.append('defs')
    for (const kind of allKinds) {
      defs
        .append('marker')
        .attr('id', `trick-graph-arrow-${kind}`)
        .attr('viewBox', '0 0 10 10')
        .attr('refX', 9)
        .attr('refY', 5)
        .attr('markerWidth', 7)
        .attr('markerHeight', 7)
        .attr('orient', 'auto-start-reverse')
        .append('path')
        .attr('d', 'M 0 0 L 10 5 L 0 10 z')
        .attr('fill', kindStyles[kind].color)
    }
    const g = svg.append('g')
    const zoomBehavior = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.1, 4])
      .on('zoom', (ev) => g.attr('transform', ev.transform))
    svg.call(zoomBehavior)

    const edge = g
      .append('g')
      .selectAll('path')
      .data(simLinks)
      .join('path')
      .attr('fill', 'none')
      .attr('stroke', (d) => kindStyles[d.kind].color)
      .attr('stroke-width', 1.6)
      .attr('stroke-dasharray', (d) => kindStyles[d.kind].dash ?? null)
      .attr('marker-end', (d) => (d.directed ? `url(#trick-graph-arrow-${d.kind})` : null))

    const node = g
      .append('g')
      .selectAll<SVGGElement, SimNode>('g')
      .data(simNodes)
      .join('g')
      .style('cursor', 'pointer')
      .on('click', (_ev, d) => pickRef.current(d.id))
    node
      .append('circle')
      .attr('r', NODE_RADIUS)
      .attr('fill', (d) =>
        d.owned ? 'var(--mantine-primary-color-filled)' : themeVar(sharedTrickColor),
      )
      .attr('stroke', 'var(--mantine-color-body)')
      .attr('stroke-width', 1.5)
    node.append('title').text((d) => d.label)
    node
      .append('text')
      .text((d) => truncate(d.label, 24))
      .attr('x', NODE_RADIUS + 4)
      .attr('y', 4)
      .attr('font-size', 12)
      .attr('fill', 'var(--mantine-color-text)')
      // A halo in the page's color keeps labels readable over edges.
      .attr('stroke', 'var(--mantine-color-body)')
      .attr('stroke-width', 3)
      .attr('paint-order', 'stroke')

    const simulation = forceSimulation<SimNode>(simNodes)
      .force(
        'link',
        forceLink<SimNode, SimLink>(simLinks)
          .id((d) => d.id)
          .distance(90),
      )
      .force('charge', forceManyBody().strength(-260))
      .force('collide', forceCollide(34))
      .force('x', forceX(width / 2).strength(0.05))
      .force('y', forceY(height / 2).strength(0.05))
    const draw = () => {
      edge.attr('d', (d) => {
        const s = d.source as SimNode
        const t = d.target as SimNode
        return straightPath(
          s.x ?? 0,
          s.y ?? 0,
          t.x ?? 0,
          t.y ?? 0,
          d.directed ? NODE_RADIUS + 3 : 0,
        ).d
      })
      node.attr('transform', (d) => `translate(${d.x ?? 0},${d.y ?? 0})`)
    }
    // Lay the graph out before showing it, then zoom so all of it fits
    // (labels hang off to the right, hence the wider right margin).
    simulation.stop()
    simulation.tick(250)
    draw()
    const xs = simNodes.map((n) => n.x ?? 0)
    const ys = simNodes.map((n) => n.y ?? 0)
    const [minX, maxX, minY, maxY] = [
      Math.min(...xs) - 30,
      Math.max(...xs) + 170,
      Math.min(...ys) - 30,
      Math.max(...ys) + 30,
    ]
    const scale = Math.min(1.4, width / (maxX - minX), height / (maxY - minY))
    svg.call(
      zoomBehavior.transform,
      zoomIdentity
        .translate((width - scale * (minX + maxX)) / 2, (height - scale * (minY + maxY)) / 2)
        .scale(scale),
    )
    simulation.on('tick', draw)

    node.call(
      drag<SVGGElement, SimNode>()
        .on('start', (ev, d) => {
          if (!ev.active) simulation.alphaTarget(0.3).restart()
          d.fx = d.x
          d.fy = d.y
        })
        .on('drag', (ev, d) => {
          d.fx = ev.x
          d.fy = ev.y
        })
        .on('end', (ev, d) => {
          if (!ev.active) simulation.alphaTarget(0)
          d.fx = null
          d.fy = null
        }),
    )

    return () => {
      simulation.stop()
      svg.selectAll('*').remove()
    }
  }, [nodes, links, width, height])

  return (
    <div ref={boxRef}>
      <svg ref={svgRef} width="100%" height={height} style={{ display: 'block' }} />
    </div>
  )
}

/**
 * How tricks build on each other: prerequisites, variations, and related
 * tricks as a graph, of the user's own tricks or of every trick they can
 * read (the built-in lists bring many). Opened from the trick library.
 */
export function TrickGraphModal({
  opened,
  onClose,
  onPick,
}: {
  opened: boolean
  onClose: () => void
  onPick: (trickId: string) => void
}) {
  const { t } = useTranslation()
  const [scope, setScope] = useState<'owned' | 'readable'>('owned')
  const [kinds, setKinds] = useState<string[]>(allKinds)
  const graphQuery = useQuery({ ...trickQueries.graph(scope), enabled: opened })
  const drawn = useMemo(
    () =>
      graphQuery.data ? layoutTrickGraph(graphQuery.data, new Set(kinds as ReferenceKind[])) : null,
    [graphQuery.data, kinds],
  )

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t('trick.howYourTricksConnect', 'How your tricks connect')}
      size={1000}
    >
      <Stack gap="sm">
        <Group justify="space-between" gap="sm">
          <SegmentedControl
            size="xs"
            value={scope}
            onChange={(v) => setScope(v as 'owned' | 'readable')}
            data={[
              { value: 'owned', label: t('trick.myTricks', 'My tricks') },
              { value: 'readable', label: t('trick.withBuiltinLists', 'With built-in lists') },
            ]}
          />
          <Chip.Group multiple value={kinds} onChange={setKinds}>
            <Group gap={6}>
              {allKinds.map((kind) => (
                <Chip
                  key={kind}
                  value={kind}
                  size="xs"
                  color={
                    kind === 'prerequisite'
                      ? referenceColors.prerequisite
                      : kind === 'variation'
                        ? referenceColors.variation
                        : referenceColors.related
                  }
                >
                  {kindStyles[kind].label}
                </Chip>
              ))}
            </Group>
          </Chip.Group>
        </Group>
        <Text size="xs" c="dimmed">
          {t(
            'trick.arrowsPointOnwardsFromAPrerequisiteToThe',
            'Arrows point onwards: from a prerequisite to the trick it leads to, from a trick to its variations. Drag to rearrange, scroll to zoom, click a trick to open it.',
          )}
        </Text>
        {graphQuery.isLoading ? <Loader /> : null}
        <ErrorAlert
          error={graphQuery.error}
          title={t('trick.couldNotLoadTheGraph', 'Could not load the graph')}
        />
        {drawn && drawn.nodes.length === 0 ? (
          <Stack gap={2}>
            <Text size="sm" c="dimmed">
              {t('shared.noEntitiesYet', 'No {{entity}} yet.', {
                entity: entityName('relation', 0),
              })}
            </Text>
            <Text size="sm" c="dimmed">
              {t(
                'trick.addRelationsFromTrickPage',
                "Add prerequisites, variations, or related tricks on a trick's page.",
              )}
              {scope === 'owned'
                ? ` ${t('trick.includeBuiltinLists', 'Include the built-in lists.')}`
                : ''}
            </Text>
          </Stack>
        ) : null}
        {drawn && drawn.nodes.length > 0 ? (
          <Box
            style={{
              border: '1px solid var(--mantine-color-default-border)',
              borderRadius: 'var(--mantine-radius-md)',
              overflow: 'hidden',
            }}
          >
            <TrickGraphView nodes={drawn.nodes} links={drawn.links} onPick={onPick} />
          </Box>
        ) : null}
      </Stack>
    </Modal>
  )
}
