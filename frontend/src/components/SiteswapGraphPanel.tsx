import { Alert, Code, Image, Paper, SegmentedControl, Stack, Text } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { lazy, Suspense, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiUrl } from '../api/client'
import { JugglingLoader } from './JugglingLoader'
import { MultiplexInput } from './MultiplexInput'
import { PropsHeightInputs } from './PropsHeightInputs'

const SiteswapStateGraph = lazy(() =>
  import('./SiteswapStateGraph').then((m) => ({ default: m.SiteswapStateGraph })),
)

type Mode = 'static' | 'interactive'

export function SiteswapGraphPanel() {
  const [searchParams] = useSearchParams()
  const [mode, setMode] = useState<Mode>('interactive')
  const [propsValue, setPropsValue] = useState<number | string>(() => {
    const p = Number(searchParams.get('props'))
    return Number.isInteger(p) && p >= 1 ? p : 3
  })
  const [heightValue, setHeightValue] = useState<number | string>(() => {
    const h = Number(searchParams.get('height'))
    return Number.isInteger(h) && h >= 1 ? h : 5
  })
  const [multiplex, setMultiplex] = useState<number | string>(1)
  const [debouncedProps] = useDebouncedValue(propsValue, 350)
  const [debouncedHeight] = useDebouncedValue(heightValue, 350)
  const [debouncedMultiplex] = useDebouncedValue(multiplex, 350)
  const [imageStatus, setImageStatus] = useState<Partial<Record<string, 'loaded' | 'error'>>>({})

  const graphUrl = useMemo(() => {
    const propsNumber = Number(debouncedProps)
    const heightNumber = Number(debouncedHeight)
    const multiplexNumber = Number(debouncedMultiplex)
    if (
      !Number.isFinite(propsNumber) ||
      !Number.isFinite(heightNumber) ||
      !Number.isFinite(multiplexNumber) ||
      propsNumber < 1 ||
      heightNumber < 0 ||
      multiplexNumber < 1
    ) {
      return ''
    }
    const params = new URLSearchParams({
      props: propsNumber.toString(),
      height: heightNumber.toString(),
      multiplex: multiplexNumber.toString(),
    })
    return `${apiUrl('graph/svg')}?${params.toString()}`
  }, [debouncedProps, debouncedHeight, debouncedMultiplex])

  const loadState = useMemo(() => {
    if (!graphUrl) return 'idle'
    return imageStatus[graphUrl] ?? 'loading'
  }, [graphUrl, imageStatus])

  const propsNumber = Number(propsValue)
  const heightNumber = Number(heightValue)

  return (
    <Stack gap="sm">
      <SegmentedControl
        value={mode}
        onChange={(v) => setMode(v as Mode)}
        data={[
          { label: 'Interactive', value: 'interactive' },
          { label: 'Static', value: 'static' },
        ]}
      />

      <PropsHeightInputs
        propsValue={propsValue}
        heightValue={heightValue}
        onPropsChange={setPropsValue}
        onHeightChange={setHeightValue}
      />

      {mode === 'static' ? (
        <>
          <MultiplexInput value={multiplex} onChange={setMultiplex} />

          {loadState === 'loading' ? <JugglingLoader message="Generating graph…" /> : null}

          {loadState === 'error' ? (
            <Alert color="red" title="Could not load graph from server">
              Make sure the backend is running. Attempted URL:{' '}
              <Code>{graphUrl}</Code>
            </Alert>
          ) : null}

          {graphUrl ? (
            <Paper withBorder radius="md" p="sm">
              <Image
                key={graphUrl}
                src={graphUrl}
                alt="Siteswap state graph"
                fit="contain"
                onLoad={() =>
                  setImageStatus((current) => ({ ...current, [graphUrl]: 'loaded' }))
                }
                onError={() =>
                  setImageStatus((current) => ({ ...current, [graphUrl]: 'error' }))
                }
              />
            </Paper>
          ) : (
            <Text size="sm" c="dimmed">
              Provide props and height to render the graph.
            </Text>
          )}
        </>
      ) : (
        <Suspense fallback={<JugglingLoader message="Loading interactive graph…" />}>
          {Number.isInteger(propsNumber) && Number.isInteger(heightNumber) ? (
            <SiteswapStateGraph balls={propsNumber} height={heightNumber} />
          ) : (
            <Text size="sm" c="dimmed">
              Provide props and height to render the graph.
            </Text>
          )}
        </Suspense>
      )}
    </Stack>
  )
}
