import { useEffect, useRef } from "react";
import * as d3 from "d3";
import type { DiagramDataset, DiagramNode, DiagramLink } from "../lib/jugglingGraph";
import { buildJugglingGraph } from "../lib/jugglingGraph";

type NodeSelection = d3.Selection<SVGCircleElement, DiagramNode, SVGSVGElement, unknown>;
type LinkSelection = d3.Selection<SVGPathElement, DiagramLink, SVGSVGElement, unknown>;

const JugglerDiff = 90;
const nodeRadius = 5;
const heightOffset = 30;
const WIDTH = 600;
const CUT = 200;
const MARGIN = { top: 0, right: 30, bottom: 50, left: 60 };

function D3Graph({
  dataset,
  numJuggler,
  beats,
}: {
  dataset: DiagramDataset;
  numJuggler: number;
  beats: number;
}) {
  const ref = useRef<SVGSVGElement | null>(null);
  const width = WIDTH - MARGIN.left - MARGIN.right;
  const height =
    JugglerDiff * (numJuggler + 1) + heightOffset - MARGIN.top - MARGIN.bottom;

  useEffect(() => {
    const svg = d3.select(ref.current!);
    svg
      .html("")
      .attr("width", width + MARGIN.left + MARGIN.right)
      .attr("height", height + MARGIN.top + MARGIN.bottom);
    svg
      .append("g")
      .attr("transform", `translate(${MARGIN.left},${MARGIN.top})`);

    const jugglers: DiagramNode[][] = [];
    for (let i = 0; i < numJuggler; i++) {
      jugglers.push(dataset.nodes.filter((d) => d.juggler === i));
    }

    const allNodes = dataset.nodes.map((d) => d.id);
    const allGroups = Array.from(new Set(dataset.nodes.map((d) => d.color)));
    const color = d3.scaleOrdinal<number, string>().domain(allGroups).range(d3.schemeSet3);
    const x = d3.scalePoint<number>().range([-CUT, width + CUT]).domain(allNodes);

    function nodeLine(nodes: DiagramNode[], lineHeightOffset: number): NodeSelection {
      return svg
        .selectAll<SVGCircleElement, DiagramNode>(".ladder-node")
        .data(nodes)
        .enter()
        .append("circle")
        .attr("cx", (d) => x(d.id) ?? 0)
        .attr("cy", height - lineHeightOffset)
        .attr("r", nodeRadius);
    }

    function resetNodes(nodes: NodeSelection) {
      nodes
        .style("fill", (d) => color(d.color))
        .style("opacity", 1)
        .attr("stroke", (d) => color(d.color));
    }

    function arcs(links: DiagramLink[], lineHeightOffset: number): LinkSelection {
      return svg
        .selectAll<SVGPathElement, DiagramLink>(".ladder-link")
        .data(links)
        .enter()
        .append("path")
        .attr("d", (d) => {
          const start = x(d.source % beats) ?? 0;
          const end = x(d.target % beats) ?? 0;
          const sourceJuggler = Math.floor(d.source / beats);
          const targetJuggler = Math.floor(d.target / beats);
          const inflexion = sourceJuggler === targetJuggler ? (start - end) / 2 : 0;
          return [
            "M", start, height - lineHeightOffset - JugglerDiff * sourceJuggler,
            "A", inflexion, ",", inflexion, 0, 0, ",",
            start < end ? 1 : 0,
            end, ",", height - lineHeightOffset - JugglerDiff * targetJuggler,
          ].join(" ");
        });
    }

    function label(nodes: DiagramNode[], lineHeightOffset: number) {
      svg
        .selectAll<SVGTextElement, DiagramNode>(".ladder-label")
        .data(nodes)
        .enter()
        .append("text")
        .attr("x", 0)
        .attr("y", 0)
        .text((d) => d.name)
        .style("text-anchor", "end")
        .style("font-size", 5)
        .attr(
          "transform",
          (d) => `translate(${(x(d.id) ?? 0) + 5},${height - lineHeightOffset})`,
        );
    }

    function resetLinks(links: LinkSelection) {
      links
        .style("stroke", "grey")
        .style("fill", "none")
        .style("opacity", 1)
        .style("stroke-opacity", 0.8)
        .style("stroke-width", 2);
    }

    function hoverNodes(nodes: NodeSelection, links: LinkSelection) {
      nodes
        .on("mouseover", function () {
          const hovered = d3.select<SVGCircleElement, DiagramNode>(this).datum();
          nodes.style("opacity", 0.2);
          d3.select(this).style("opacity", 1);
          links
            .style("stroke", (link_d) =>
              link_d.source === hovered.id || link_d.target === hovered.id
                ? color(hovered.color)
                : "#b8b8b8",
            )
            .style("stroke-opacity", (link_d) =>
              link_d.source === hovered.id || link_d.target === hovered.id ? 1 : 0.2,
            )
            .style("stroke-width", (link_d) =>
              link_d.source === hovered.id || link_d.target === hovered.id ? 4 : 1,
            );
        })
        .on("mouseout", () => {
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
            .style("stroke", (link_d) =>
              link_d.color === hovered.color ? color(hovered.color) : "grey",
            )
            .style("stroke-opacity", (link_d) =>
              link_d.color === hovered.color ? 1 : 0.2,
            )
            .style("stroke-width", (link_d) =>
              link_d.color === hovered.color ? 4 : 1,
            );
        })
        .on("mouseout", () => resetLinks(links));
    }

    const links = arcs(dataset.links, heightOffset);
    resetLinks(links);

    const lines: NodeSelection[] = [];
    jugglers.forEach((juggler, i) => {
      const nodes = nodeLine(juggler, heightOffset + i * JugglerDiff);
      resetNodes(nodes);
      lines.push(nodes);
    });
    jugglers.forEach((juggler, i) => {
      label(juggler, 10 + i * JugglerDiff);
    });
    lines.forEach((line) => hoverNodes(line, links));
    hoverLinks(links);
  }, [dataset, height, width, numJuggler, beats]);

  return (
    <svg
      width={width + MARGIN.left + MARGIN.right}
      height={height + MARGIN.top + MARGIN.bottom}
      viewBox={`0 0 ${width} ${height}`}
      ref={ref}
    />
  );
}

/**
 * Standalone ladder diagram for a vanilla siteswap sequence.
 * Computes the beat graph client-side; no server round-trip required.
 */
export function SiteswapLadderDiagram({ sequence }: { sequence: string }) {
  const { dataset, numJuggler, beats } = buildJugglingGraph(sequence);
  return <D3Graph dataset={dataset} numJuggler={numJuggler} beats={beats} />;
}
