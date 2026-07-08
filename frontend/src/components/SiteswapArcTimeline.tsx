import { orbitColor } from "../lib/orbitColors";
import { orbitsOf } from "../lib/siteswapExplorer";
import type { SwapAnimation } from "./OrbitCircle";

interface SiteswapArcTimelineProps {
  /** Throw heights for one period. */
  throws: number[];
  /** Ordered picked sites (at most two), highlighted with their pick order. */
  selection?: number[];
  /** When set, sites are clickable; omit for a read-only view. */
  onPickSite?: (site: number) => void;
  anim?: SwapAnimation | null;
  /** Animation progress in [0, 1]. */
  animT?: number;
}

const UNIT = 38;
const MARGIN = 26;
const BASE = 210;
const HEIGHT_UNIT = 17;
const MAX_ARC = 188;
const SVG_HEIGHT = 250;

const NODE_FILL = "var(--mantine-color-body)";
const GHOST_FILL = "var(--mantine-color-default)";
const DIMMED = "var(--mantine-color-dimmed)";
const AXIS = "var(--mantine-color-default-border)";
const MONO = "var(--mantine-font-family-monospace, ui-monospace, monospace)";

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * One period of a vanilla siteswap on a time axis, each throw drawn as an arc
 * from its beat to its landing beat. The single-axis sibling of the ladder
 * diagram, sharing its orbit colours; landings past the period show as ghost
 * beats of the next repetition.
 */
export function SiteswapArcTimeline({
  throws,
  selection = [],
  onPickSite,
  anim = null,
  animT = 0,
}: SiteswapArcTimelineProps) {
  const period = throws.length;
  const { beatOrbit } = orbitsOf(throws);
  const interactive = onPickSite !== undefined;

  // During a swap animation the two arcs morph between old and new height.
  const displayHeight = (beat: number) =>
    anim ? lerp(anim.fromThrows[beat], throws[beat], animT) : throws[beat];

  const landings = throws.map((height, i) => i + height);
  const oldLandings = anim ? anim.fromThrows.map((height, i) => i + height) : [];
  const span = Math.max(period, ...landings, ...oldLandings) + 1;
  const width = MARGIN * 2 + (span - 1) * UNIT;
  const xOf = (beat: number) => MARGIN + beat * UNIT;

  return (
    <div style={{ overflowX: "auto" }}>
      <svg
        width={Math.max(width, 300)}
        height={SVG_HEIGHT}
        style={{ display: "block", margin: "0 auto", userSelect: "none" }}
      >
        <line
          x1={MARGIN - 6}
          y1={BASE}
          x2={width - MARGIN + 6}
          y2={BASE}
          stroke={AXIS}
          strokeWidth="1.5"
        />
        {throws.map((_, i) => {
          const value = displayHeight(i);
          if (value <= 0) return null;
          const x1 = xOf(i);
          const x2 = xOf(i + value);
          const arcHeight = Math.min(MAX_ARC, value * HEIGHT_UNIT + 6);
          const mid = (x1 + x2) / 2;
          const color = orbitColor(beatOrbit[i]);
          const path = `M ${x1} ${BASE} Q ${mid} ${BASE - 2 * arcHeight} ${x2} ${BASE}`;
          return (
            <g key={`arc-${i}`}>
              <path d={path} fill="none" stroke={color} strokeWidth="2.2" opacity="0.9" />
              <text
                x={mid}
                y={BASE - arcHeight - 5}
                textAnchor="middle"
                fontFamily={MONO}
                fontSize="12"
                fontWeight="700"
                fill={color}
              >
                {Math.round(value)}
              </text>
            </g>
          );
        })}
        {Array.from({ length: span }).map((_, beat) => {
          const real = beat < period;
          const color = real ? orbitColor(beatOrbit[beat]) : AXIS;
          const order = selection.indexOf(beat);
          const selected = order !== -1;
          return (
            <g
              key={`beat-${beat}`}
              onClick={interactive && real ? () => onPickSite(beat) : undefined}
              style={interactive && real ? { cursor: "pointer" } : undefined}
            >
              <circle
                cx={xOf(beat)}
                cy={BASE}
                r={real ? 8 : 4}
                fill={selected ? color : real ? NODE_FILL : GHOST_FILL}
                stroke={color}
                strokeWidth={selected ? 3 : real ? 2 : 1}
              />
              <text
                x={xOf(beat)}
                y={BASE + 20}
                textAnchor="middle"
                fontFamily={MONO}
                fontSize="9"
                fill={DIMMED}
              >
                {beat}
              </text>
              {selected ? (
                <text
                  x={xOf(beat)}
                  y={BASE + 33}
                  textAnchor="middle"
                  fontFamily={MONO}
                  fontSize="10"
                  fontWeight="700"
                  fill={color}
                >
                  #{order + 1}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
