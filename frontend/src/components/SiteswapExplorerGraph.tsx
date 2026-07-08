import { useMemo } from "react";
import {
  ballCount,
  type PatternEdge,
  type PatternNode,
} from "../lib/siteswapExplorer";
import { formatThrows } from "../lib/siteswapNotation";

interface SiteswapExplorerGraphProps {
  nodes: Record<string, PatternNode>;
  edges: PatternEdge[];
  /** Node shown as active (the workbench pattern). */
  currentId: string;
  onSelectNode: (id: string) => void;
}

const NODE_W = 74;
const NODE_H = 28;
const SLOT_W = 92;
const ROW_H = 58;
const BAND_GAP = 40;
const TOP = 46;
const LEFT = 54;

const NODE_FILL = "var(--mantine-color-body)";
const NODE_STROKE = "var(--mantine-color-default-border)";
const NODE_TEXT = "var(--mantine-color-text)";
const ACTIVE_FILL = "var(--mantine-primary-color-filled)";
const ACTIVE_TEXT = "var(--mantine-primary-color-contrast, var(--mantine-color-white))";
const EDGE = "var(--mantine-color-default-border)";
const DIMMED = "var(--mantine-color-dimmed)";
const GRID = "var(--mantine-color-default)";
const MONO = "var(--mantine-font-family-monospace, ui-monospace, monospace)";

interface Layout {
  positions: Record<string, { x: number; y: number }>;
  width: number;
  height: number;
  periods: number[];
  bandCenter: Record<number, number>;
  balls: number;
  levels: number[];
}

/**
 * Grid layout: one column band per period (left to right), one row per
 * excitedness level (max throw above the ball count, top to bottom). Patterns
 * sharing a band and level spread horizontally.
 */
function computeLayout(list: PatternNode[]): Layout {
  if (list.length === 0) {
    return { positions: {}, width: 320, height: 200, periods: [], bandCenter: {}, balls: 0, levels: [] };
  }
  const balls = Math.round(ballCount(list[0].throws));
  const periods = [...new Set(list.map((n) => n.period))].sort((a, b) => a - b);
  const levelOf = (n: PatternNode) => Math.max(...n.throws) - balls;

  const compare = (a: number[], b: number[]) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
    return 0;
  };

  let maxLevel = 0;
  const bands = new Map<number, { groups: Map<number, PatternNode[]>; width: number }>();
  for (const period of periods) {
    const groups = new Map<number, PatternNode[]>();
    for (const node of list.filter((n) => n.period === period)) {
      const level = levelOf(node);
      maxLevel = Math.max(maxLevel, level);
      const group = groups.get(level) ?? [];
      group.push(node);
      groups.set(level, group);
    }
    for (const group of groups.values()) group.sort((a, b) => compare(b.throws, a.throws));
    const maxCount = Math.max(1, ...[...groups.values()].map((g) => g.length));
    bands.set(period, { groups, width: maxCount * SLOT_W });
  }

  let x = LEFT;
  const bandX: Record<number, number> = {};
  const bandCenter: Record<number, number> = {};
  for (const period of periods) {
    bandX[period] = x;
    bandCenter[period] = x + bands.get(period)!.width / 2;
    x += bands.get(period)!.width + BAND_GAP;
  }

  const positions: Record<string, { x: number; y: number }> = {};
  for (const period of periods) {
    const { groups, width } = bands.get(period)!;
    for (const [level, group] of groups) {
      group.forEach((node, k) => {
        positions[node.id] = {
          x: bandX[period] + width / 2 + (k - (group.length - 1) / 2) * SLOT_W,
          y: TOP + level * ROW_H,
        };
      });
    }
  }

  return {
    positions,
    width: Math.max(x, 320),
    height: TOP + (maxLevel + 1) * ROW_H + 24,
    periods,
    bandCenter,
    balls,
    levels: Array.from({ length: maxLevel + 1 }, (_, i) => i),
  };
}

/**
 * The pattern graph built so far: nodes are canonical siteswaps, edges are
 * undirected landing-site swaps (solid) or repetitions (dashed). Clicking a
 * node loads it into the workbench.
 */
export function SiteswapExplorerGraph({
  nodes,
  edges,
  currentId,
  onSelectNode,
}: SiteswapExplorerGraphProps) {
  const list = useMemo(() => Object.values(nodes), [nodes]);
  const { positions, width, height, periods, bandCenter, balls, levels } = useMemo(
    () => computeLayout(list),
    [list],
  );

  return (
    <div style={{ overflow: "auto", height: "100%" }}>
      <svg width={Math.max(width, 320)} height={Math.max(height, 200)} style={{ display: "block" }}>
        {levels.map((level) => (
          <g key={`level-${level}`}>
            <line
              x1={LEFT - 14}
              y1={TOP + level * ROW_H}
              x2={width}
              y2={TOP + level * ROW_H}
              stroke={GRID}
              strokeWidth="1"
            />
            <text
              x={8}
              y={TOP + level * ROW_H + 4}
              fontSize="9"
              fill={DIMMED}
              fontFamily={MONO}
            >
              {level === 0 ? "grnd" : `max ${formatThrows([balls + level])}`}
            </text>
          </g>
        ))}
        {periods.map((period) => (
          <text
            key={`period-${period}`}
            x={bandCenter[period]}
            y={18}
            textAnchor="middle"
            fontSize="10"
            fill={DIMMED}
            fontFamily={MONO}
            fontWeight="700"
          >
            period {period}
          </text>
        ))}
        {edges.map((edge) => {
          const a = positions[edge.a];
          const b = positions[edge.b];
          if (!a || !b) return null;
          // Bow each edge slightly so parallel grid lines stay distinguishable.
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          const nx = -(b.y - a.y);
          const ny = b.x - a.x;
          const nl = Math.hypot(nx, ny) || 1;
          const ctrl = { x: mx + (nx / nl) * 12, y: my + (ny / nl) * 12 };
          return (
            <path
              key={edge.id}
              d={`M ${a.x} ${a.y} Q ${ctrl.x} ${ctrl.y} ${b.x} ${b.y}`}
              fill="none"
              stroke={EDGE}
              strokeWidth="1.4"
              strokeDasharray={edge.kind === "repeat" ? "4 3" : undefined}
              opacity="0.85"
            />
          );
        })}
        {list.map((node) => {
          const pos = positions[node.id];
          if (!pos) return null;
          const active = node.id === currentId;
          return (
            <g
              key={node.id}
              style={{ cursor: "pointer" }}
              onClick={() => onSelectNode(node.id)}
            >
              <rect
                x={pos.x - NODE_W / 2}
                y={pos.y - NODE_H / 2}
                width={NODE_W}
                height={NODE_H}
                rx="6"
                fill={active ? ACTIVE_FILL : NODE_FILL}
                stroke={active ? ACTIVE_FILL : NODE_STROKE}
                strokeWidth={active ? 2 : 1.2}
              />
              <text
                x={pos.x}
                y={pos.y + 5}
                textAnchor="middle"
                fontFamily={MONO}
                fontSize="13"
                fontWeight="700"
                fill={active ? ACTIVE_TEXT : NODE_TEXT}
              >
                {formatThrows(node.throws)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
