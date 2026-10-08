import { orbitColor } from "../lib/orbitColors";
import { landingPermutation, orbitsOf } from "../lib/siteswapExplorer";

/**
 * Animation of a landing-site swap: the arrows of `from` and `to` glide from
 * their old landing sites to the swapped ones. `fromThrows` is the pattern
 * before the swap; the component computes the old landing positions from it.
 */
export interface SwapAnimation {
  from: number;
  to: number;
  fromThrows: number[];
  /** Changing key restarts the animation. */
  key: string;
}

interface PermutationCircleProps {
  /** Throw heights; beats are laid out clockwise starting at the top. */
  throws: number[];
  /** Ordered picked sites (at most two), highlighted with their pick order. */
  selection?: number[];
  /** When set, sites are clickable; omit for a read-only view. */
  onPickSite?: (site: number) => void;
  anim?: SwapAnimation | null;
  /** Animation progress in [0, 1]. */
  animT?: number;
  maxWidth?: number;
}

const CX = 150;
const CY = 150;
const R = 112;

const NODE_FILL = "var(--mantine-color-body)";
const NODE_TEXT = "var(--mantine-color-text)";
const DIMMED = "var(--mantine-color-dimmed)";
const RING = "var(--mantine-color-default-border)";
const MONO = "var(--mantine-font-family-monospace, ui-monospace, monospace)";

function pointOf(beat: number, period: number) {
  const angle = (-90 + (beat * 360) / period) * (Math.PI / 180);
  return { x: CX + R * Math.cos(angle), y: CY + R * Math.sin(angle) };
}

type Point = { x: number; y: number };

const lerp = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

/** Quadratic arc bowed towards the centre, plus an arrow head at the target. */
function arrow(a: Point, b: Point) {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const k = 0.28;
  const ctrl = { x: mx + (CX - mx) * k, y: my + (CY - my) * k };
  const path = `M ${a.x} ${a.y} Q ${ctrl.x} ${ctrl.y} ${b.x} ${b.y}`;
  const dx = b.x - ctrl.x;
  const dy = b.y - ctrl.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const back = 13;
  const wide = 5.5;
  const tip = { x: b.x - ux * 9, y: b.y - uy * 9 };
  const p1 = { x: tip.x - ux * back - uy * wide, y: tip.y - uy * back + ux * wide };
  const p2 = { x: tip.x - ux * back + uy * wide, y: tip.y - uy * back - ux * wide };
  return { path, head: `${tip.x},${tip.y} ${p1.x},${p1.y} ${p2.x},${p2.y}` };
}

/** Small loop drawn outwards for throws that land back on their own beat. */
function selfLoop(beat: number, period: number) {
  const a = pointOf(beat, period);
  const out = (-90 + (beat * 360) / period) * (Math.PI / 180);
  const ox = Math.cos(out);
  const oy = Math.sin(out);
  const c1 = { x: a.x + ox * 30 - oy * 16, y: a.y + oy * 30 + ox * 16 };
  const c2 = { x: a.x + ox * 30 + oy * 16, y: a.y + oy * 30 - ox * 16 };
  return `M ${a.x} ${a.y} C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${a.x} ${a.y}`;
}

/**
 * Permutation view of a vanilla siteswap: beats on a circle, an arrow from
 * each beat to where its throw lands. Arrows are coloured by the landing
 * permutation's cycle decomposition (site orbit), not by individual prop
 * identity - a single-orbit pattern like 741 draws every arrow the same
 * colour here, even though its 4 props are physically distinct.
 */
export function PermutationCircle({
  throws,
  selection = [],
  onPickSite,
  anim = null,
  animT = 0,
  maxWidth = 330,
}: PermutationCircleProps) {
  const period = throws.length;
  const { beatOrbit } = orbitsOf(throws);
  const perm = landingPermutation(throws);
  const oldPerm = anim ? landingPermutation(anim.fromThrows) : null;
  const interactive = onPickSite !== undefined;

  return (
    <svg
      viewBox="0 0 300 300"
      style={{
        width: "100%",
        maxWidth,
        display: "block",
        margin: "0 auto",
        userSelect: "none",
      }}
    >
      <circle cx={CX} cy={CY} r={R} fill="none" stroke={RING} strokeWidth="1" />
      {throws.map((_, i) => {
        const color = orbitColor(beatOrbit[i]);
        const a = pointOf(i, period);
        if (perm[i] === i) {
          return (
            <path
              key={`arrow-${i}`}
              d={selfLoop(i, period)}
              fill="none"
              stroke={color}
              strokeWidth="2"
              opacity="0.9"
            />
          );
        }
        let b = pointOf(perm[i], period);
        if (anim && oldPerm && (i === anim.from || i === anim.to)) {
          // The swapped arrows glide from their old landing to the other's.
          const other = i === anim.from ? anim.to : anim.from;
          b = lerp(pointOf(oldPerm[i], period), pointOf(oldPerm[other], period), animT);
        }
        const { path, head } = arrow(a, b);
        return (
          <g key={`arrow-${i}`}>
            <path d={path} fill="none" stroke={color} strokeWidth="2.2" opacity="0.92" />
            <polygon points={head} fill={color} />
          </g>
        );
      })}
      {throws.map((height, i) => {
        const a = pointOf(i, period);
        const color = orbitColor(beatOrbit[i]);
        const order = selection.indexOf(i);
        const selected = order !== -1;
        return (
          <g
            key={`site-${i}`}
            onClick={interactive ? () => onPickSite(i) : undefined}
            style={interactive ? { cursor: "pointer" } : undefined}
          >
            <circle
              cx={a.x}
              cy={a.y}
              r="16"
              fill={selected ? color : NODE_FILL}
              stroke={color}
              strokeWidth={selected ? 3 : 2}
            />
            <text
              x={a.x}
              y={a.y + 5}
              textAnchor="middle"
              fontFamily={MONO}
              fontSize="15"
              fontWeight="700"
              fill={selected ? NODE_FILL : NODE_TEXT}
            >
              {height}
            </text>
            <text
              x={a.x}
              y={a.y - 22}
              textAnchor="middle"
              fontFamily={MONO}
              fontSize="9"
              fill={DIMMED}
            >
              {i}
            </text>
            {selected ? (
              <text
                x={a.x + 17}
                y={a.y - 12}
                textAnchor="middle"
                fontFamily={MONO}
                fontSize="11"
                fontWeight="700"
                fill={color}
              >
                {order + 1}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}
