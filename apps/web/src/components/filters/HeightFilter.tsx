import { useId, type CSSProperties } from 'react'
import { Anchor, Group, Text, UnstyledButton } from '@mantine/core'
import { DoneIcon, ResetIcon } from '../../icons'
import { throwToChar } from '../../lib/siteswapNotation'
import {
  HEIGHT_EXCLUDE,
  HEIGHT_INCLUDE,
  HEIGHT_MUST,
  type HeightState,
} from '../../lib/heightStates'
import { excludedHeightColor, heightChipColors, requiredHeightColor, themeVar } from '../../colors'

export { HEIGHT_INCLUDE, HEIGHT_EXCLUDE, HEIGHT_MUST }
export type { HeightState }

const FULL_CYCLE: HeightState[] = [HEIGHT_INCLUDE, HEIGHT_EXCLUDE, HEIGHT_MUST]
const BINARY_CYCLE: HeightState[] = [HEIGHT_INCLUDE, HEIGHT_EXCLUDE]

/** A chip's state as a screen reader says it, and as the legend names it. */
const STATE_LABELS: Record<HeightState, string> = {
  [HEIGHT_INCLUDE]: 'Include',
  [HEIGHT_EXCLUDE]: 'Exclude',
  [HEIGHT_MUST]: 'Must include',
}

const CHIP_STYLES: Record<HeightState, CSSProperties> = {
  [HEIGHT_INCLUDE]: {
    background: 'var(--mantine-color-default)',
    border: '1px solid var(--mantine-color-default-border)',
    color: 'var(--mantine-color-text)',
  },
  [HEIGHT_EXCLUDE]: {
    background: themeVar(heightChipColors.excluded.background),
    border: `1px solid ${themeVar(heightChipColors.excluded.border)}`,
    color: themeVar(excludedHeightColor),
  },
  [HEIGHT_MUST]: {
    background: themeVar(heightChipColors.required.background),
    border: `1px solid ${themeVar(heightChipColors.required.border)}`,
    color: themeVar(requiredHeightColor),
  },
}

interface HeightFilterProps {
  min: number
  max: number
  states: Record<number, HeightState>
  onSetState: (height: number, state: HeightState) => void
  /** When false, chips only cycle include↔exclude (no "must" state). Default true. */
  withMust?: boolean
  /** When provided, shows a reset button that returns every height to "include". */
  onReset?: () => void
}

export function HeightFilter({
  min,
  max,
  states,
  onSetState,
  withMust = true,
  onReset,
}: HeightFilterProps) {
  const labelId = useId()
  const cycle = withMust ? FULL_CYCLE : BINARY_CYCLE
  const canReset = Object.values(states).some((s) => s !== HEIGHT_INCLUDE)

  const heights: number[] = []
  for (let h = min; h <= max; h++) heights.push(h)

  return (
    <div>
      <Text id={labelId} size="sm" fw={600} mb={4} lh={1.3}>
        Height filter
      </Text>
      <Group gap={6} mih={36} role="group" aria-labelledby={labelId}>
        {heights.map((h) => {
          const state = states[h] ?? HEIGHT_INCLUDE
          const chipStyle = CHIP_STYLES[state]
          const next = cycle[(cycle.indexOf(state) + 1) % cycle.length]
          return (
            <UnstyledButton
              key={h}
              onClick={() => onSetState(h, next)}
              // Three states, so not aria-pressed: the label says which one,
              // and what a click changes it to.
              aria-label={`Height ${throwToChar(h)}: ${STATE_LABELS[state].toLowerCase()}`}
              aria-description={`Click to ${STATE_LABELS[next].toLowerCase()}`}
              title={`Height ${throwToChar(h)}: ${STATE_LABELS[state].toLowerCase()} (click to cycle)`}
              style={{
                ...chipStyle,
                minWidth: 34,
                height: 34,
                padding: '0 6px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                borderRadius: 6,
                fontSize: 14,
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                cursor: 'pointer',
                userSelect: 'none',
                transition: 'border-color 120ms, background 120ms, color 120ms',
                textDecoration: state === HEIGHT_EXCLUDE ? 'line-through' : 'none',
              }}
            >
              {throwToChar(h)}
              {state === HEIGHT_MUST ? (
                <DoneIcon size={13} style={{ verticalAlign: 'middle' }} />
              ) : null}
            </UnstyledButton>
          )
        })}
      </Group>
      {/* Wraps on a phone rather than pushing the reset link off screen. */}
      <Group gap={18} mt={12}>
        <Text size="xs" c="dimmed">
          Click to cycle
        </Text>
        <LegendItem styleKey={HEIGHT_INCLUDE} />
        <LegendItem styleKey={HEIGHT_EXCLUDE} />
        {withMust && <LegendItem styleKey={HEIGHT_MUST} />}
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
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              flexShrink: 0,
              cursor: canReset ? 'pointer' : 'default',
              opacity: canReset ? 1 : 0.5,
            }}
          >
            <ResetIcon size={12} />
            Reset
          </Anchor>
        )}
      </Group>
    </div>
  )
}

function LegendItem({ styleKey }: { styleKey: HeightState }) {
  const { background, border } = CHIP_STYLES[styleKey]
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
        {STATE_LABELS[styleKey]}
      </Text>
    </Group>
  )
}
