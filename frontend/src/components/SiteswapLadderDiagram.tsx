import { useState, useEffect, useRef } from "react";
import { ActionIcon, Box, Popover, SegmentedControl, Stack, Tooltip } from "@mantine/core";
import { GearIcon } from "@phosphor-icons/react/dist/icons/Gear";
import classes from "./SiteswapLadderDiagram.module.css";
import * as d3 from "d3";
import type { DiagramDataset, DiagramNode, DiagramLink, DiagramMode } from "../lib/jugglingGraph";
import { buildJugglingGraph } from "../lib/jugglingGraph";

// TODO: a zoom option, or configuring how many beats to show.
// also really long patterns could not be fully shown now (so maybe at least warn)
type NodeSelection = d3.Selection<SVGCircleElement, DiagramNode, SVGSVGElement, unknown>;
type LinkSelection = d3.Selection<SVGPathElement, DiagramLink, SVGSVGElement, unknown>;

// Orbit colours sourced from the Mantine theme so they follow light/dark mode.
const ORBIT_COLORS = [
  'var(--mantine-color-blue-5)',
  'var(--mantine-color-red-5)',
  'var(--mantine-color-green-6)',
  'var(--mantine-color-orange-5)',
  'var(--mantine-color-grape-5)',
  'var(--mantine-color-teal-5)',
  'var(--mantine-color-yellow-5)',
  'var(--mantine-color-pink-5)',
  'var(--mantine-color-cyan-5)',
  'var(--mantine-color-lime-6)',
  'var(--mantine-color-indigo-5)',
  'var(--mantine-color-violet-5)',
];

const STROKE_DEFAULT = 'var(--mantine-color-gray-5)';
const STROKE_DIMMED  = 'var(--mantine-color-gray-3)';
const TEXT_COLOR     = 'var(--mantine-color-text)';

const LINE_DIFF     = 90;
const NODE_RADIUS   = 5;
const HEIGHT_OFFSET = 30;
const WIDTH         = 600;
const CUT           = 200;
const MARGIN        = { top: 0, right: 30, bottom: 50, left: 60 };

function D3Graph({
  dataset,
  numJuggler,
  beats,
  mode,
}: {
  dataset: DiagramDataset;
  numJuggler: number;
  beats: number;
  mode: DiagramMode;
}) {
  const ref = useRef<SVGSVGElement | null>(null);
  const width  = WIDTH - MARGIN.left - MARGIN.right;
  const height = LINE_DIFF * (numJuggler + 1) + HEIGHT_OFFSET - MARGIN.top - MARGIN.bottom;

  useEffect(() => {
    const svg = d3.select(ref.current!);
    svg
      .html("")
      .attr("width",  width  + MARGIN.left + MARGIN.right)
      .attr("height", height + MARGIN.top  + MARGIN.bottom);

    const allGroups = Array.from(new Set(dataset.nodes.map((d) => d.color)));
    const colorScale = d3
      .scaleOrdinal<number, string>()
      .domain(allGroups)
      .range(ORBIT_COLORS);

    // X scale keyed on beat index (0..beats-1). Node IDs encode
    // (line * beats + beat), so we use id % beats for x lookup.
    const beatDomain = Array.from({ length: beats }, (_, i) => i);
    const x = d3.scalePoint<number>().range([-CUT, width + CUT]).domain(beatDomain);

    const jugglers: DiagramNode[][] = [];
    for (let i = 0; i < numJuggler; i++) {
      jugglers.push(dataset.nodes.filter((d) => d.juggler === i));
    }

    function rowY(line: number) {
      return height - HEIGHT_OFFSET - LINE_DIFF * line;
    }

    function nodeLine(nodes: DiagramNode[], line: number): NodeSelection {
      return svg
        .selectAll<SVGCircleElement, DiagramNode>(".ladder-node-" + line)
        .data(nodes)
        .enter()
        .append("circle")
        .attr("cx", (d) => x(d.id % beats) ?? 0)
        .attr("cy", rowY(line))
        .attr("r", NODE_RADIUS);
    }

    function resetNodes(nodes: NodeSelection) {
      nodes
        .style("fill",    (d) => colorScale(d.color))
        .style("opacity", 1)
        .attr("stroke",   (d) => colorScale(d.color));
    }

    function arcs(links: DiagramLink[]): LinkSelection {
      return svg
        .selectAll<SVGPathElement, DiagramLink>(".ladder-link")
        .data(links)
        .enter()
        .append("path")
        .attr("d", (d) => {
          const start   = x(d.source % beats) ?? 0;
          const end     = x(d.target % beats) ?? 0;
          const srcLine = Math.floor(d.source / beats);
          const tgtLine = Math.floor(d.target / beats);
          const srcY    = rowY(srcLine);
          const tgtY    = rowY(tgtLine);
          // Same-row throws arc above/below the row; cross-row draws straight.
          const inflexion = srcLine === tgtLine ? (start - end) / 2 : 0;
          return [
            "M", start, srcY,
            "A", inflexion, ",", inflexion, 0, 0, ",",
            start < end ? 1 : 0,
            end, ",", tgtY,
          ].join(" ");
        });
    }

    function resetLinks(links: LinkSelection) {
      links
        .style("stroke",         STROKE_DEFAULT)
        .style("fill",           "none")
        .style("opacity",        1)
        .style("stroke-opacity", 0.8)
        .style("stroke-width",   2);
    }

    function showOrbitLabels(orbitColor: number) {
      links
        .filter((ld) => ld.color === orbitColor)
        .each(function () {
          const el = this as SVGPathElement;
          const pt = el.getPointAtLength(el.getTotalLength() / 2);
          const ld = d3.select<SVGPathElement, DiagramLink>(el).datum();
          svg
            .append("text")
            .attr("class", "arc-label")
            .attr("x", pt.x)
            .attr("y", pt.y - 6)
            .attr("text-anchor", "middle")
            .style("font-size", "11px")
            .style("font-weight", "600")
            .style("fill", TEXT_COLOR)
            .style("pointer-events", "none")
            .text(ld.value);
        });
    }

    function hoverNodes(nodes: NodeSelection, links: LinkSelection) {
      nodes
        .on("mouseover", function () {
          const hovered = d3.select<SVGCircleElement, DiagramNode>(this).datum();
          nodes.style("opacity", 0.2);
          d3.select(this).style("opacity", 1);
          links
            .style("stroke", (ld) =>
              ld.color === hovered.color ? colorScale(hovered.color) : STROKE_DIMMED,
            )
            .style("stroke-opacity", (ld) => (ld.color === hovered.color ? 1 : 0.2))
            .style("stroke-width",   (ld) => (ld.color === hovered.color ? 4 : 1));
          showOrbitLabels(hovered.color);
        })
        .on("mouseout", () => {
          svg.selectAll(".arc-label").remove();
          resetNodes(nodes);
          resetLinks(links);
        });
    }

    function hoverLinks(links: LinkSelection) {
      links
        .on("mouseover", function () {
          const hovered = d3.select<SVGPathElement, DiagramLink>(this).datum();
          links.style("stroke-opacity", 0.2);
          d3.select(this).style("opacity", 1);
          links
            .style("stroke", (ld) =>
              ld.color === hovered.color ? colorScale(hovered.color) : STROKE_DEFAULT,
            )
            .style("stroke-opacity", (ld) => (ld.color === hovered.color ? 1 : 0.2))
            .style("stroke-width",   (ld) => (ld.color === hovered.color ? 4 : 1));
          showOrbitLabels(hovered.color);
        })
        .on("mouseout", () => {
          svg.selectAll(".arc-label").remove();
          resetLinks(links);
        });
    }

    // Hand labels ("R" / "L") pinned to the left edge in ladder mode.
    if (mode === 'ladder') {
      ['R', 'L'].forEach((label, i) => {
        svg
          .append("text")
          .attr("x", 10)
          .attr("y", rowY(i) + 4)
          .attr("text-anchor", "start")
          .style("font-size", "11px")
          .style("font-weight", "600")
          .style("fill", TEXT_COLOR)
          .text(label);
      });
    }

    const links = arcs(dataset.links);
    resetLinks(links);

    const lines: NodeSelection[] = [];
    jugglers.forEach((juggler, i) => {
      const nodes = nodeLine(juggler, i);
      resetNodes(nodes);
      lines.push(nodes);
    });
    lines.forEach((line) => hoverNodes(line, links));
    hoverLinks(links);
  }, [dataset, height, width, numJuggler, beats, mode]);

  return (
    <svg
      width={width  + MARGIN.left + MARGIN.right}
      height={height + MARGIN.top  + MARGIN.bottom}
      viewBox={`0 0 ${width + MARGIN.left + MARGIN.right} ${height + MARGIN.top + MARGIN.bottom}`}
      ref={ref}
    />
  );
}

export function SiteswapLadderDiagram({ sequence }: { sequence: string }) {
  const [mode, setMode] = useState<DiagramMode>('ladder');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { dataset, numJuggler, beats } = buildJugglingGraph(sequence, mode);

  return (
    <Stack gap="xs">
      <Box className={classes.wrapper}>
        <D3Graph
          dataset={dataset}
          numJuggler={numJuggler}
          beats={beats}
          mode={mode}
        />

        <Popover
          opened={settingsOpen}
          onChange={setSettingsOpen}
          position="bottom-end"
          withArrow
          shadow="md"
        >
          <Popover.Target>
            <Tooltip label="Diagram settings" disabled={settingsOpen}>
              <ActionIcon
                className={classes.settingsBtn}
                style={settingsOpen ? { opacity: 1 } : undefined}
                size="sm"
                variant="subtle"
                color="gray"
                aria-label="Diagram settings"
                onClick={() => setSettingsOpen((o) => !o)}
              >
                <GearIcon size={15} />
              </ActionIcon>
            </Tooltip>
          </Popover.Target>
          <Popover.Dropdown>
            <SegmentedControl
              value={mode}
              onChange={(v) => setMode(v as DiagramMode)}
              data={[
                { value: 'ladder', label: 'Ladder' },
                { value: 'single', label: 'Single axis' },
              ]}
              size="xs"
            />
          </Popover.Dropdown>
        </Popover>
      </Box>
    </Stack>
  );
}
