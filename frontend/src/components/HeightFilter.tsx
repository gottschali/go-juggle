import type { CSSProperties } from "react";
import { Anchor, Group, Text, UnstyledButton } from "@mantine/core";
import { CheckIcon } from "@phosphor-icons/react/dist/icons/Check";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/icons/ArrowCounterClockwise";
import { throwToChar } from "../lib/siteswapMatrix";

export const HEIGHT_INCLUDE = "include" as const;
export const HEIGHT_EXCLUDE = "exclude" as const;
export const HEIGHT_MUST = "must" as const;

export type HeightState =
  | typeof HEIGHT_INCLUDE
  | typeof HEIGHT_EXCLUDE
  | typeof HEIGHT_MUST;

const FULL_CYCLE: HeightState[] = [HEIGHT_INCLUDE, HEIGHT_EXCLUDE, HEIGHT_MUST];
const BINARY_CYCLE: HeightState[] = [HEIGHT_INCLUDE, HEIGHT_EXCLUDE];

const CHIP_STYLES: Record<HeightState, CSSProperties> = {
  [HEIGHT_INCLUDE]: {
    background: "var(--mantine-color-default)",
    border: "1px solid var(--mantine-color-default-border)",
    color: "var(--mantine-color-text)",
  },
  [HEIGHT_EXCLUDE]: {
    background: "var(--mantine-color-red-0)",
    border: "1px solid var(--mantine-color-red-3)",
    color: "var(--mantine-color-red-7)",
  },
  [HEIGHT_MUST]: {
    background: "var(--mantine-color-green-0)",
    border: "1px solid var(--mantine-color-green-3)",
    color: "var(--mantine-color-green-7)",
  },
};

interface HeightFilterProps {
  min: number;
  max: number;
  states: Record<number, HeightState>;
  onSetState: (height: number, state: HeightState) => void;
  /** When false, chips only cycle include↔exclude (no "must" state). Default true. */
  withMust?: boolean;
  /** When provided, shows a reset button that returns every height to "include". */
  onReset?: () => void;
}

export function HeightFilter({
  min,
  max,
  states,
  onSetState,
  withMust = true,
  onReset,
}: HeightFilterProps) {
  const cycle = withMust ? FULL_CYCLE : BINARY_CYCLE;
  const canReset = Object.values(states).some((s) => s !== HEIGHT_INCLUDE);

  const heights: number[] = [];
  for (let h = min; h <= max; h++) heights.push(h);

  return (
    <div>
      <Text size="sm" fw={600} mb={4} style={{ lineHeight: 1.3 }}>
        Height filter
      </Text>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, minHeight: 36 }}>
        {heights.map((h) => {
          const state = states[h] ?? HEIGHT_INCLUDE;
          const chipStyle = CHIP_STYLES[state];
          const next = cycle[(cycle.indexOf(state) + 1) % cycle.length];
          return (
            <UnstyledButton
              key={h}
              onClick={() => onSetState(h, next)}
              title={`Height ${throwToChar(h)} — ${state} (click to cycle)`}
              style={{
                ...chipStyle,
                minWidth: 34,
                height: 34,
                padding: "0 6px",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 3,
                borderRadius: 6,
                fontSize: 14,
                fontWeight: 600,
                fontVariantNumeric: "tabular-nums",
                cursor: "pointer",
                userSelect: "none",
                transition: "border-color 120ms, background 120ms, color 120ms",
                textDecoration:
                  state === HEIGHT_EXCLUDE ? "line-through" : "none",
              }}
            >
              {throwToChar(h)}
              {state === HEIGHT_MUST ? (
                <CheckIcon size={13} style={{ verticalAlign: "middle" }} />
              ) : null}
            </UnstyledButton>
          );
        })}
      </div>
      <Group gap={18} mt={12} wrap="nowrap">
        <Text size="xs" c="dimmed">
          Click to cycle
        </Text>
        <LegendItem styleKey={HEIGHT_INCLUDE} label="Include" />
        <LegendItem styleKey={HEIGHT_EXCLUDE} label="Exclude" />
        {withMust && <LegendItem styleKey={HEIGHT_MUST} label="Must include" />}
        {onReset && (
          <Anchor
            component="button"
            type="button"
            size="xs"
            c="dimmed"
            onClick={onReset}
            disabled={!canReset}
            ml="auto"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              flexShrink: 0,
              cursor: canReset ? "pointer" : "default",
              opacity: canReset ? 1 : 0.5,
            }}
          >
            <ArrowCounterClockwiseIcon size={12} />
            Reset
          </Anchor>
        )}
      </Group>
    </div>
  );
}

function LegendItem({
  styleKey,
  label,
}: {
  styleKey: HeightState;
  label: string;
}) {
  const { background, border } = CHIP_STYLES[styleKey];
  return (
    <Group gap={6} align="center">
      <div
        style={{
          width: 13,
          height: 13,
          borderRadius: 4,
          background: background as string,
          border: border as string,
          flexShrink: 0,
        }}
      />
      <Text size="xs" c="dimmed">
        {label}
      </Text>
    </Group>
  );
}
