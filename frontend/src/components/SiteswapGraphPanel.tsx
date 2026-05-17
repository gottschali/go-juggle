import { Group, Image, NumberInput, Paper, Stack, Text } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useMemo, useState } from 'react'
import { graphBase } from '../api/client'

export function SiteswapGraphPanel() {
  const [propsValue, setPropsValue] = useState<number | string>(3)
  const [heightValue, setHeightValue] = useState<number | string>(5)
  const [debouncedProps] = useDebouncedValue(propsValue, 350)
  const [debouncedHeight] = useDebouncedValue(heightValue, 350)

  const graphUrl = useMemo(() => {
    const propsNumber = Number(debouncedProps)
    const heightNumber = Number(debouncedHeight)
    if (!Number.isFinite(propsNumber) || !Number.isFinite(heightNumber) || propsNumber < 1 || heightNumber < 0) {
      return ''
    }
    const params = new URLSearchParams({
      props: propsNumber.toString(),
      height: heightNumber.toString(),
    })
    return `${graphBase}/svg?${params.toString()}`
  }, [debouncedProps, debouncedHeight])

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

      {graphUrl ? (
        <Paper withBorder radius="md" p="sm">
          <Image src={graphUrl} alt="Siteswap state graph" fit="contain" />
        </Paper>
      ) : (
        <Text size="sm" c="dimmed">
          Provide props and height to render the graph.
        </Text>
      )}
    </Stack>
  )
}
