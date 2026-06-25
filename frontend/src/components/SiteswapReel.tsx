import { Text } from "@mantine/core";
import type { CSSProperties } from "react";
import type { BeatToken } from "../lib/siteswapBeats";
import classes from "./SiteswapReel.module.css";

interface SiteswapReelProps {
  tokens: BeatToken[];
  /** Index of the beat shown in the centre (large) slot. */
  currentIndex: number;
  /** Upcoming beats shown above the centre. */
  rowsAbove?: number;
  /** Past beats shown below the centre. */
  rowsBelow?: number;
  /** Slide-down animation length, ms (capped so it never outlasts a beat). */
  slideMs?: number;
  /** Optional caption, e.g. a juggler label for passing patterns. */
  label?: string;
}

const ROW_H = 56; // px — uniform row height keeps the one-row slide exact.

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export function SiteswapReel({
  tokens,
  currentIndex,
  rowsAbove = 2,
  rowsBelow = 2,
  slideMs = 140,
  label,
}: SiteswapReelProps) {
  const period = tokens.length;
  if (period === 0) {
    return null;
  }

  const visibleRows = rowsAbove + rowsBelow + 1;
  // One buffer row each side so nothing gaps in during the slide.
  const top = -(rowsAbove + 1);
  const bottom = rowsBelow + 1;
  // Centre the column so the p=0 row sits in the middle of the window.
  const columnTop = ((rowsBelow - rowsAbove) / 2 - 1) * ROW_H;

  const positions: number[] = [];
  for (let p = top; p <= bottom; p++) {
    positions.push(p);
  }

  const rootStyle: CSSProperties = {
    height: visibleRows * ROW_H,
    ["--reel-slide-ms" as string]: `${Math.min(slideMs, 240)}ms`,
    ["--reel-row-h" as string]: `${ROW_H}px`,
  };

  return (
    <div className={classes.reel} style={rootStyle} aria-hidden>
      <div className={classes.fade} />
      {/* Re-key on currentIndex so the slide animation replays each beat. */}
      <div
        key={currentIndex}
        className={classes.column}
        style={{ top: columnTop }}
      >
        {positions.map((p) => {
          const token = tokens[mod(currentIndex - p, period)];
          const distance = Math.abs(p);
          const isCurrent = p === 0;
          const rowStyle: CSSProperties = {
            height: ROW_H,
            fontSize: `${3 / (1 + distance * 0.6)}rem`,
            opacity: Math.max(0.2, 1 - distance * 0.28),
          };
          return (
            <div
              key={p}
              className={`${classes.row} ${isCurrent ? classes.current : ""}`}
              style={rowStyle}
            >
              {token.isRest ? (
                <span className={classes.rest}>·</span>
              ) : (
                token.text
              )}
            </div>
          );
        })}
      </div>
      <div className={classes.center} style={{ height: ROW_H }} />
      {label ? (
        <Text className={classes.label} size="xs" c="dimmed">
          {label}
        </Text>
      ) : null}
    </div>
  );
}
