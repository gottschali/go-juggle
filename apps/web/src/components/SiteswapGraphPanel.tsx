import { Alert, Code, Image, Paper, SegmentedControl, Stack, Switch, Text } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { lazy, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiUrl } from '../api/client'
import { fetchGraphJSON } from '../api/siteswap'
import { CornerSettingsPopover } from './CornerSettingsPopover'
import { ForceExpertPanel } from '../graph/expert/ForceExpertPanel'
import {
  DEFAULT_FORCE_CONFIG,
  isValidForceConfig,
  type ForceConfig,
} from '../graph/expert/ForceConfig'
import { LAYOUT_OPTIONS } from '../graph/layouts/registry'
import type { LayoutId } from '../graph/layouts/types'
import { HEIGHT_EXCLUDE, HeightFilter } from './HeightFilter'
import type { HeightState } from './HeightFilter'
import { heightsForState } from '../lib/heightStates'
import { JugglingLoader, JugglingLoaderSuspense } from './JugglingLoader'
import { MultiplexInput } from './MultiplexInput'
import { PropsHeightInputs } from './PropsHeightInputs'
import { SiteswapPatternInput } from './SiteswapPatternInput'
import { dangerColor } from '../colors'

const SiteswapStateGraph = lazy(() =>
  import('./SiteswapStateGraph').then((m) => ({ default: m.SiteswapStateGraph })),
)

type Mode = 'static' | 'interactive'

const FORCE_CONFIG_STORAGE_KEY = 'graph-force-config'

function loadForceConfig(): ForceConfig {
  if (typeof window === 'undefined') return DEFAULT_FORCE_CONFIG
  const stored = window.localStorage.getItem(FORCE_CONFIG_STORAGE_KEY)
  if (!stored) return DEFAULT_FORCE_CONFIG
  try {
    const parsed = JSON.parse(stored)
    return isValidForceConfig(parsed) ? parsed : DEFAULT_FORCE_CONFIG
  } catch {
    return DEFAULT_FORCE_CONFIG
  }
}

export function SiteswapGraphPanel() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [mode, setMode] = useState<Mode>(() => {
    const m = searchParams.get('mode')
    return m === 'static' ? 'static' : 'interactive'
  })
  const [layout, setLayout] = useState<LayoutId>(() => {
    const l = searchParams.get('layout')
    return l === 'circle' || l === 'concentric' ? l : 'force'
  })
  const [forceConfig, setForceConfig] = useState<ForceConfig>(loadForceConfig)
  const [propsValue, setPropsValue] = useState<number | string>(() => {
    const p = Number(searchParams.get('props'))
    return Number.isInteger(p) && p >= 1 ? p : 3
  })
  const [heightValue, setHeightValue] = useState<number | string>(() => {
    const h = Number(searchParams.get('height'))
    return Number.isInteger(h) && h >= 1 ? h : 5
  })
  const [multiplex, setMultiplex] = useState<number | string>(1)
  const [patternValue, setPatternValue] = useState(() => searchParams.get('pattern') ?? '')
  const [heightStates, setHeightStates] = useState<Record<number, HeightState>>({})
  const [hideDeadEnds, setHideDeadEnds] = useState(true)
  const [debouncedProps] = useDebouncedValue(propsValue, 350)
  const [debouncedHeight] = useDebouncedValue(heightValue, 350)
  const [debouncedMultiplex] = useDebouncedValue(multiplex, 350)
  const [debouncedPattern] = useDebouncedValue(patternValue, 350)
  const [imageStatus, setImageStatus] = useState<Partial<Record<string, 'loaded' | 'error'>>>({})

  function handleModeChange(v: string) {
    const m = v as Mode
    setMode(m)
    setSearchParams(
      (prev) => {
        prev.set('mode', m)
        return prev
      },
      { replace: true },
    )
  }

  function handleLayoutChange(v: string) {
    const l = v as LayoutId
    setLayout(l)
    setSearchParams(
      (prev) => {
        if (l === 'force') prev.delete('layout')
        else prev.set('layout', l)
        return prev
      },
      { replace: true },
    )
  }

  useEffect(() => {
    if (typeof window === 'undefined') return
    window.localStorage.setItem(FORCE_CONFIG_STORAGE_KEY, JSON.stringify(forceConfig))
  }, [forceConfig])

  function handlePatternChange(v: string) {
    setPatternValue(v)
    setSearchParams(
      (prev) => {
        if (v) prev.set('pattern', v)
        else prev.delete('pattern')
        return prev
      },
      { replace: true },
    )
  }

  const propsNumber = Number(propsValue)
  const heightNumber = Number(heightValue)
  const multiplexNumber = Number(debouncedMultiplex)

  // The interactive graph is computed by the Go WASM module.
  const wantsGraph =
    mode === 'interactive' && Number.isInteger(propsNumber) && Number.isInteger(heightNumber)

  const graphQuery = useQuery({
    queryKey: ['graph-json', Number(debouncedProps), Number(debouncedHeight), multiplexNumber],
    queryFn: () => fetchGraphJSON(Number(debouncedProps), Number(debouncedHeight), multiplexNumber),
    enabled: wantsGraph,
  })

  const graphUrl = useMemo(() => {
    const propsNum = Number(debouncedProps)
    const heightNum = Number(debouncedHeight)
    const multiplexNum = Number(debouncedMultiplex)
    if (
      !Number.isFinite(propsNum) ||
      !Number.isFinite(heightNum) ||
      !Number.isFinite(multiplexNum) ||
      propsNum < 1 ||
      heightNum < 0 ||
      multiplexNum < 1
    )
      return ''
    const params = new URLSearchParams({
      props: propsNum.toString(),
      height: heightNum.toString(),
      multiplex: multiplexNum.toString(),
    })
    return `${apiUrl('graph/svg')}?${params.toString()}`
  }, [debouncedProps, debouncedHeight, debouncedMultiplex])

  const loadState = useMemo(() => {
    if (!graphUrl) return 'idle'
    return imageStatus[graphUrl] ?? 'loading'
  }, [graphUrl, imageStatus])

  const excludeHeights = useMemo(
    () => heightsForState(heightStates, HEIGHT_EXCLUDE),
    [heightStates],
  )

  // patternView: only for non-multiplex interactive graphs
  const patternView =
    mode === 'interactive' && multiplexNumber <= 1 && debouncedPattern.trim()
      ? debouncedPattern.trim()
      : undefined

  return (
    <Stack gap="sm">
      <PropsHeightInputs
        propsValue={propsValue}
        heightValue={heightValue}
        onPropsChange={setPropsValue}
        onHeightChange={setHeightValue}
      />

      {mode === 'interactive' ? (
        <SiteswapPatternInput
          label="Highlight pattern"
          value={patternValue}
          onChange={handlePatternChange}
        />
      ) : null}

      <CornerSettingsPopover
        label="Graph settings"
        buttonSize="input-md"
        settings={
          <Stack gap="sm" style={{ minWidth: 220 }}>
            <SegmentedControl
              value={mode}
              onChange={handleModeChange}
              size="xs"
              data={[
                { label: 'Interactive', value: 'interactive' },
                { label: 'Static', value: 'static' },
              ]}
            />
            {mode === 'interactive' ? (
              <SegmentedControl
                value={layout}
                onChange={handleLayoutChange}
                size="xs"
                data={LAYOUT_OPTIONS}
              />
            ) : null}
            {mode === 'interactive' ? (
              <Switch
                size="xs"
                label="Hide dead ends"
                description="With heights left out, hide the states and throws no pattern can use any more"
                checked={hideDeadEnds}
                onChange={(e) => setHideDeadEnds(e.currentTarget.checked)}
              />
            ) : null}
            {mode === 'interactive' && layout === 'force' ? (
              <ForceExpertPanel value={forceConfig} onChange={setForceConfig} />
            ) : null}
            <MultiplexInput value={multiplex} onChange={setMultiplex} />
          </Stack>
        }
      >
        {mode === 'interactive' ? (
          <JugglingLoaderSuspense message="Loading interactive graph...">
            {wantsGraph ? (
              graphQuery.data ? (
                <SiteswapStateGraph
                  excludeHeights={excludeHeights}
                  hideDeadEnds={hideDeadEnds}
                  data={graphQuery.data}
                  patternView={patternView}
                  layout={layout}
                  forceConfig={forceConfig}
                />
              ) : graphQuery.isError ? (
                <Text size="sm" c={dangerColor}>
                  Could not compute the state graph: {(graphQuery.error as Error).message}
                </Text>
              ) : (
                <JugglingLoader message="Computing state graph..." />
              )
            ) : (
              <Text size="sm" c="dimmed">
                Provide props and height to render the graph.
              </Text>
            )}
          </JugglingLoaderSuspense>
        ) : (
          <>
            {loadState === 'loading' ? <JugglingLoader message="Generating graph…" /> : null}

            {loadState === 'error' ? (
              <Alert color={dangerColor} title="Could not load graph from server">
                Make sure the backend is running. Attempted URL: <Code>{graphUrl}</Code>
              </Alert>
            ) : null}

            {graphUrl ? (
              <Paper withBorder radius="md" p="sm">
                <Image
                  key={graphUrl}
                  src={graphUrl}
                  alt="Siteswap state graph"
                  fit="contain"
                  onLoad={() => setImageStatus((c) => ({ ...c, [graphUrl]: 'loaded' }))}
                  onError={() => setImageStatus((c) => ({ ...c, [graphUrl]: 'error' }))}
                />
              </Paper>
            ) : (
              <Text size="sm" c="dimmed">
                Provide props and height to render the graph.
              </Text>
            )}
          </>
        )}
      </CornerSettingsPopover>

      {mode === 'interactive' && Number.isInteger(heightNumber) && heightNumber >= 0 ? (
        <HeightFilter
          withMust={false}
          min={0}
          max={heightNumber}
          states={heightStates}
          onSetState={(h, s) => setHeightStates((prev) => ({ ...prev, [h]: s }))}
          onReset={() => setHeightStates({})}
        />
      ) : null}
    </Stack>
  )
}
