import { Alert, Group, Loader, NumberInput, Paper, Stack, Text } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { fetchDiagram } from '../api/siteswap'

export function SiteswapDiagramPanel() {
  const [propsValue, setPropsValue] = useState<number | string>(3)
  const [heightValue, setHeightValue] = useState<number | string>(5)
  const [debouncedProps] = useDebouncedValue(propsValue, 350)
  const [debouncedHeight] = useDebouncedValue(heightValue, 350)

  const propsNumber = Number(debouncedProps)
  const heightNumber = Number(debouncedHeight)
  const hasValidInputs =
    Number.isFinite(propsNumber) && Number.isFinite(heightNumber) && propsNumber >= 1 && heightNumber >= 0

  const query = useQuery({
    queryKey: ['siteswap-diagram', propsNumber, heightNumber],
    queryFn: () => fetchDiagram(propsNumber, heightNumber),
    enabled: hasValidInputs,
  })

  return (
    <Stack gap="sm">
      <Group grow>
        <NumberInput
          label="Props"
          min={1}
          max={20}
          value={propsValue}
          onChange={setPropsValue}
        />
        <NumberInput
          label="Max height"
          min={0}
          max={20}
          value={heightValue}
          onChange={setHeightValue}
        />
      </Group>

      {query.isLoading ? (
        <Group gap="xs">
          <Loader size="sm" />
          <Text size="sm">Generating diagram…</Text>
        </Group>
      ) : null}

      {query.error instanceof Error ? (
        <Alert color="red" title="Unable to generate diagram">
          {query.error.message}
        </Alert>
      ) : null}

      {query.data ? (
        <Paper withBorder radius="md" p="sm">
          <Text component="pre" style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'monospace' }}>
            {query.data.diagram}
          </Text>
        </Paper>
      ) : null}
    </Stack>
  )
}
