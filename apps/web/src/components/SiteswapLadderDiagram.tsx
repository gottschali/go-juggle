import { useState, useEffect, useRef } from 'react'
import { NumberInput, ScrollArea, SegmentedControl, Stack, Text } from '@mantine/core'
import { CornerSettingsPopover } from './CornerSettingsPopover'
import * as d3 from 'd3'
import type { DiagramDataset, DiagramNode, DiagramLink, DiagramMode } from '../lib/jugglingGraph'
import { buildJugglingGraph, parseSequenceThrows } from '../lib/jugglingGraph'
import { SiteswapArcTimeline, type ArcColorMode } from './SiteswapArcTimeline'

// TODO: a zoom option for the two-line ladder mode (single-axis mode already
// has a repetitions control). Really long patterns still can't be fully shown
// here, so maybe at least warn.
type NodeSelection = d3.Selection<SVGCircleElement, DiagramNode, SVGSVGElement, unknown>
type LinkSelection = d3.Selection<SVGPathElement, DiagramLink, SVGSVGElement, unknown>

import { ORBIT_COLORS } from '../lib/orbitColors'
import { ladderStrokeColors, themeVar } from '../colors'

const STROKE_DEFAULT = themeVar(ladderStrokeColors.normal)
const STROKE_DIMMED = themeVar(ladderStrokeColors.dimmed)
const TEXT_COLOR = 'var(--mantine-color-text)'

const LINE_DIFF = 90
const NODE_RADIUS = 5
const HEIGHT_OFFSET = 30
const WIDTH = 600
const CUT = 200
const MARGIN = { top: 0, right: 30, bottom: 50, left: 60 }

function D3Graph({
  dataset,
  numJuggler,
  beats,
  mode,
}: {
  dataset: DiagramDataset
  numJuggler: number
  beats: number
  mode: DiagramMode
}) {
  const ref = useRef<SVGSVGElement | null>(null)
  const width = WIDTH - MARGIN.left - MARGIN.right
  const height = LINE_DIFF * (numJuggler + 1) + HEIGHT_OFFSET - MARGIN.top - MARGIN.bottom

  useEffect(() => {
    const svg = d3.select(ref.current!)
    svg
      .html('')
      .attr('width', width + MARGIN.left + MARGIN.right)
      .attr('height', height + MARGIN.top + MARGIN.bottom)

    const allGroups = Array.from(new Set(dataset.nodes.map((d) => d.color)))
    const colorScale = d3.scaleOrdinal<number, string>().domain(allGroups).range(ORBIT_COLORS)

    // X scale keyed on beat index (0..beats-1). Node IDs encode
    // (line * beats + beat), so we use id % beats for x lookup.
    const beatDomain = Array.from({ length: beats }, (_, i) => i)
    const x = d3
      .scalePoint<number>()
      .range([-CUT, width + CUT])
      .domain(beatDomain)

    const jugglers: DiagramNode[][] = []
    for (let i = 0; i < numJuggler; i++) {
      jugglers.push(dataset.nodes.filter((d) => d.juggler === i))
    }

    function rowY(line: number) {
      return height - HEIGHT_OFFSET - LINE_DIFF * line
    }

    function nodeLine(nodes: DiagramNode[], line: number): NodeSelection {
      return svg
        .selectAll<SVGCircleElement, DiagramNode>('.ladder-node-' + line)
        .data(nodes)
        .enter()
        .append('circle')
        .attr('cx', (d) => x(d.id % beats) ?? 0)
        .attr('cy', rowY(line))
        .attr('r', NODE_RADIUS)
    }

    function resetNodes(nodes: NodeSelection) {
      nodes
        .style('fill', (d) => colorScale(d.color))
        .style('opacity', 1)
        .attr('stroke', (d) => colorScale(d.color))
    }

    function arcs(links: DiagramLink[]): LinkSelection {
      return svg
        .selectAll<SVGPathElement, DiagramLink>('.ladder-link')
        .data(links)
        .enter()
        .append('path')
        .attr('d', (d) => {
          const start = x(d.source % beats) ?? 0
          const end = x(d.target % beats) ?? 0
          const srcLine = Math.floor(d.source / beats)
          const tgtLine = Math.floor(d.target / beats)
          const srcY = rowY(srcLine)
          const tgtY = rowY(tgtLine)
          // Same-row throws arc above/below the row; cross-row draws straight.
          const inflexion = srcLine === tgtLine ? (start - end) / 2 : 0
          return [
            'M',
            start,
            srcY,
            'A',
            inflexion,
            ',',
            inflexion,
            0,
            0,
            ',',
            start < end ? 1 : 0,
            end,
            ',',
            tgtY,
          ].join(' ')
        })
    }

    function resetLinks(links: LinkSelection) {
      links
        .style('stroke', STROKE_DEFAULT)
        .style('fill', 'none')
        .style('opacity', 1)
        .style('stroke-opacity', 0.8)
        .style('stroke-width', 2)
    }

    function showOrbitLabels(orbitColor: number) {
      links
        .filter((ld) => ld.color === orbitColor)
        .each(function () {
          const el = this as SVGPathElement
          const pt = el.getPointAtLength(el.getTotalLength() / 2)
          const ld = d3.select<SVGPathElement, DiagramLink>(el).datum()
          svg
            .append('text')
            .attr('class', 'arc-label')
            .attr('x', pt.x)
            .attr('y', pt.y - 6)
            .attr('text-anchor', 'middle')
            .style('font-size', '11px')
            .style('font-weight', '600')
            .style('fill', TEXT_COLOR)
            .style('pointer-events', 'none')
            .text(ld.value)
        })
    }

    // Emphasize one orbit: matching links get the orbit colour, the rest fade
    // to dimStroke. Also draws the orbit's throw-value labels.
    function highlightOrbit(links: LinkSelection, orbitColor: number, dimStroke: string) {
      links
        .style('stroke', (ld) => (ld.color === orbitColor ? colorScale(orbitColor) : dimStroke))
        .style('stroke-opacity', (ld) => (ld.color === orbitColor ? 1 : 0.2))
        .style('stroke-width', (ld) => (ld.color === orbitColor ? 4 : 1))
      showOrbitLabels(orbitColor)
    }

    function hoverNodes(nodes: NodeSelection, links: LinkSelection) {
      nodes
        .on('mouseover', function () {
          const hovered = d3.select<SVGCircleElement, DiagramNode>(this).datum()
          nodes.style('opacity', 0.2)
          d3.select(this).style('opacity', 1)
          highlightOrbit(links, hovered.color, STROKE_DIMMED)
        })
        .on('mouseout', () => {
          svg.selectAll('.arc-label').remove()
          resetNodes(nodes)
          resetLinks(links)
        })
    }

    function hoverLinks(links: LinkSelection) {
      links
        .on('mouseover', function () {
          const hovered = d3.select<SVGPathElement, DiagramLink>(this).datum()
          d3.select(this).style('opacity', 1)
          highlightOrbit(links, hovered.color, STROKE_DEFAULT)
        })
        .on('mouseout', () => {
          svg.selectAll('.arc-label').remove()
          resetLinks(links)
        })
    }

    // Hand labels ("R" / "L") pinned to the left edge in ladder mode.
    if (mode === 'ladder') {
      ;['R', 'L'].forEach((label, i) => {
        svg
          .append('text')
          .attr('x', 10)
          .attr('y', rowY(i) + 4)
          .attr('text-anchor', 'start')
          .style('font-size', '11px')
          .style('font-weight', '600')
          .style('fill', TEXT_COLOR)
          .text(label)
      })
    }

    const links = arcs(dataset.links)
    resetLinks(links)

    const lines: NodeSelection[] = []
    jugglers.forEach((juggler, i) => {
      const nodes = nodeLine(juggler, i)
      resetNodes(nodes)
      lines.push(nodes)
    })
    lines.forEach((line) => hoverNodes(line, links))
    hoverLinks(links)
  }, [dataset, height, width, numJuggler, beats, mode])

  return (
    // Wider than a phone: scrolls inside its box at a readable size, rather
    // than widening the page (which zooms the whole page out on a phone).
    <ScrollArea type="auto" offsetScrollbars>
      <svg
        width={width + MARGIN.left + MARGIN.right}
        height={height + MARGIN.top + MARGIN.bottom}
        viewBox={`0 0 ${width + MARGIN.left + MARGIN.right} ${height + MARGIN.top + MARGIN.bottom}`}
        ref={ref}
      />
    </ScrollArea>
  )
}

export function SiteswapLadderDiagram({ sequence }: { sequence: string }) {
  const [mode, setMode] = useState<DiagramMode>('ladder')
  const [colorBy, setColorBy] = useState<ArcColorMode>('orbit')
  const [periods, setPeriods] = useState(1)

  return (
    <Stack gap="xs">
      <CornerSettingsPopover
        label="Diagram settings"
        settings={
          <Stack gap="xs">
            <SegmentedControl
              value={mode}
              onChange={(v) => setMode(v as DiagramMode)}
              data={[
                { value: 'ladder', label: 'Ladder' },
                { value: 'single', label: 'Single axis' },
              ]}
              size="xs"
            />
            {mode === 'single' ? (
              <>
                <Stack gap={4}>
                  <Text size="xs" c="dimmed">
                    Color by
                  </Text>
                  <SegmentedControl
                    value={colorBy}
                    onChange={(v) => setColorBy(v as ArcColorMode)}
                    data={[
                      { value: 'orbit', label: 'Orbit' },
                      { value: 'prop', label: 'Prop' },
                      { value: 'height', label: 'Height' },
                    ]}
                    size="xs"
                  />
                </Stack>
                <NumberInput
                  label="Repetitions"
                  size="xs"
                  min={1}
                  max={8}
                  value={periods}
                  onChange={(v) => setPeriods(typeof v === 'number' ? v : 1)}
                  w={100}
                />
              </>
            ) : null}
          </Stack>
        }
      >
        {mode === 'single' ? (
          <SiteswapArcTimeline
            throws={parseSequenceThrows(sequence)}
            colorBy={colorBy}
            periods={periods}
          />
        ) : (
          <LadderD3Graph sequence={sequence} mode={mode} />
        )}
      </CornerSettingsPopover>
    </Stack>
  )
}

/** Wires buildJugglingGraph's dataset into the D3 renderer; only used for the two-line ladder mode. */
function LadderD3Graph({ sequence, mode }: { sequence: string; mode: DiagramMode }) {
  const { dataset, numJuggler, beats } = buildJugglingGraph(sequence, mode)
  return <D3Graph dataset={dataset} numJuggler={numJuggler} beats={beats} mode={mode} />
}
