import { Text } from "@mantine/core";
import type { CSSProperties } from "react";
import type { BeatToken } from "../lib/siteswapBeats";
import classes from "./SiteswapReel.module.css";

interface SiteswapReelProps {
  tokens: BeatToken[];
  /** Index of the beat shown in the focused (large) slot. */
  currentIndex: number;
  /** Upcoming beats shown above the focus (teleprompter lookahead). */
  rowsAbove?: number;
  /** Past beats shown below the focus. */
  rowsBelow?: number;
  /** Height of each row in px; the focused throw scales with it. */
  rowHeight?: number;
  /** Slide-down animation length, ms (capped so it never outlasts a beat). */
  slideMs?: number;
  /** Optional caption, e.g. a juggler label for passing patterns. */
  label?: string;
}

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export function SiteswapReel({
  tokens,
  currentIndex,
  rowsAbove = 4,
  rowsBelow = 1,
  rowHeight = 72,
  slideMs = 140,
  label,
}: SiteswapReelProps) {
  const period = tokens.length;

  const visibleRows = rowsAbove + rowsBelow + 1;
  // One buffer row each side so nothing gaps in during the slide.
  const top = -(rowsAbove + 1);
  const bottom = rowsBelow + 1;
  // The focus row sits `rowsAbove` rows down (low for teleprompter lookahead);
  // the column's single top buffer row hangs just above the window.
  const columnTop = -rowHeight;
  const focusTop = rowsAbove * rowHeight;

  const positions: number[] = [];
  for (let p = top; p <= bottom; p++) {
    positions.push(p);
  }

  const rootStyle: CSSProperties = {
    height: visibleRows * rowHeight,
    ["--reel-slide-ms" as string]: `${Math.min(slideMs, 240)}ms`,
    ["--reel-row-h" as string]: `${rowHeight}px`,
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
          const token = period > 0 ? tokens[mod(currentIndex - p, period)] : undefined;
          const distance = Math.abs(p);
          const isCurrent = p === 0;
          const rowStyle: CSSProperties = {
            height: rowHeight,
            fontSize: `${(rowHeight * 0.82) / (1 + distance * 0.5)}px`,
            opacity: Math.max(0.3, 1 - distance * 0.16),
          };
          return (
            <div
              key={p}
              className={`${classes.row} ${isCurrent ? classes.current : ""}`}
              style={rowStyle}
            >
              {token && token.isRest ? (
                <span className={classes.rest}>·</span>
              ) : (
                (token?.text ?? "")
              )}
            </div>
          );
        })}
      </div>
      <div
        className={classes.center}
        style={{ height: rowHeight, top: focusTop }}
      />
      {label ? (
        <Text className={classes.label} size="xs" c="dimmed">
          {label}
        </Text>
      ) : null}
    </div>
  );
}
