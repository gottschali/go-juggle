import { Code, Group, Text, Tooltip, UnstyledButton } from '@mantine/core'
import { accentColor, themeVar } from '../colors'

interface SiteswapStatesSequenceProps {
  states: string[]
  /** Makes each state a button (e.g. to point it out in the state graph). */
  onStateClick?: (state: string) => void
  /** The state currently picked, drawn highlighted. */
  activeState?: string | null
}

function formatState(state: string): string {
  return state.split('').join(' ')
}

export function SiteswapStatesSequence({
  states,
  onStateClick,
  activeState,
}: SiteswapStatesSequenceProps) {
  if (states.length === 0) return null
  return (
    <Group gap="xs" wrap="wrap" align="center">
      {states.map((state, i) => {
        const active = state === activeState
        const code = (
          <Code
            bg={active ? themeVar(accentColor, 'light') : undefined}
            c={active ? themeVar(accentColor, 'light-color') : undefined}
          >
            {formatState(state)}
          </Code>
        )
        return (
          <Group key={i} gap="xs" align="center" wrap="nowrap">
            {onStateClick ? (
              <Tooltip label="Show in the state graph" openDelay={400}>
                <UnstyledButton
                  onClick={() => onStateClick(state)}
                  aria-label={`Show state ${state} in the state graph`}
                  aria-pressed={active}
                >
                  {code}
                </UnstyledButton>
              </Tooltip>
            ) : (
              code
            )}
            {i < states.length - 1 ? (
              <Text size="xs" c="dimmed">
                -&gt;
              </Text>
            ) : null}
          </Group>
        )
      })}
    </Group>
  )
}
