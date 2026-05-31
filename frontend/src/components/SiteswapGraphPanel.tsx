import { Alert, Image, Paper, Stack, Text } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useEffect, useMemo, useState } from 'react'
import { apiUrl } from '../api/client'
import { JugglingLoader } from './JugglingLoader'
import { PropsHeightInputs } from './PropsHeightInputs'

export function SiteswapGraphPanel() {
  const [propsValue, setPropsValue] = useState<number | string>(3)
  const [heightValue, setHeightValue] = useState<number | string>(5)
  const [debouncedProps] = useDebouncedValue(propsValue, 350)
  const [debouncedHeight] = useDebouncedValue(heightValue, 350)
  const [loadState, setLoadState] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle')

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
    return `${apiUrl('graph/svg')}?${params.toString()}`
  }, [debouncedProps, debouncedHeight])

  useEffect(() => {
    if (!graphUrl) {
      setLoadState('idle')
      return
    }
    setLoadState('loading')
  }, [graphUrl])

  return (
    <Stack gap="sm">
      <PropsHeightInputs
        propsValue={propsValue}
        heightValue={heightValue}
        onPropsChange={setPropsValue}
        onHeightChange={setHeightValue}
      />

      {loadState === 'loading' ? <JugglingLoader message="Generating graph…" /> : null}

      {loadState === 'error' ? (
        <Alert color="red" title="Unable to generate graph">
          Please double-check the props and height values.
        </Alert>
      ) : null}

      {graphUrl ? (
        <Paper withBorder radius="md" p="sm">
          <Image
            key={graphUrl}
            src={graphUrl}
            alt="Siteswap state graph"
            fit="contain"
            onLoad={() => setLoadState('loaded')}
            onError={() => setLoadState('error')}
          />
        </Paper>
      ) : (
        <Text size="sm" c="dimmed">
          Provide props and height to render the graph.
        </Text>
      )}
    </Stack>
  )
}
