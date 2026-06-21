import { Code, Group, Text } from '@mantine/core'

interface SiteswapStatesSequenceProps {
  states: string[]
}

function formatState(state: string): string {
  return state.split('').join(' ')
}

export function SiteswapStatesSequence({ states }: SiteswapStatesSequenceProps) {
  if (states.length === 0) return null
  return (
    <Group gap="xs" wrap="wrap" align="center">
      {states.map((state, i) => (
        <Group key={i} gap="xs" align="center" wrap="nowrap">
          <Code>{formatState(state)}</Code>
          {i < states.length - 1 ? (
            <Text size="xs" c="dimmed">-&gt;</Text>
          ) : null}
        </Group>
      ))}
    </Group>
  )
}
