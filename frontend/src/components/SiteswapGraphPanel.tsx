import { Alert, Image, NumberInput, Paper, SegmentedControl, Stack, Text } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { lazy, Suspense, useMemo, useState } from 'react'
import { apiUrl } from '../api/client'
import { ExperimentalRibbon } from './ExperimentalRibbon'
import { JugglingLoader } from './JugglingLoader'
import { PropsHeightInputs } from './PropsHeightInputs'

const SiteswapStateGraph = lazy(() =>
  import('./SiteswapStateGraph').then((m) => ({ default: m.SiteswapStateGraph })),
)

type Mode = 'static' | 'interactive'

export function SiteswapGraphPanel() {
  const [mode, setMode] = useState<Mode>('interactive')
  const [propsValue, setPropsValue] = useState<number | string>(3)
  const [heightValue, setHeightValue] = useState<number | string>(5)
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
          <ExperimentalRibbon>
            <NumberInput
              label="Multiplex"
              description="Max balls thrown at once"
              min={1}
              max={10}
              value={multiplex}
              onChange={setMultiplex}
            />
          </ExperimentalRibbon>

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
