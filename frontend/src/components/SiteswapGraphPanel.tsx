import {
  ActionIcon,
  Alert,
  Box,
  Code,
  Image,
  Paper,
  Popover,
  SegmentedControl,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { GearIcon } from '@phosphor-icons/react/dist/icons/Gear'
import { lazy, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiUrl } from '../api/client'
import { fetchGraphJSON } from '../api/siteswap'
import { HEIGHT_EXCLUDE, HeightFilter } from './HeightFilter'
import type { HeightState } from './HeightFilter'
import { JugglingLoader, JugglingLoaderSuspense } from './JugglingLoader'
import { MultiplexInput } from './MultiplexInput'
import { PropsHeightInputs } from './PropsHeightInputs'
import { SiteswapPatternInput } from './SiteswapPatternInput'
import classes from './SiteswapGraphPanel.module.css'

const SiteswapStateGraph = lazy(() =>
  import('./SiteswapStateGraph').then((m) => ({ default: m.SiteswapStateGraph })),
)

type Mode = 'static' | 'interactive'

export function SiteswapGraphPanel() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [mode, setMode] = useState<Mode>(() => {
    const m = searchParams.get('mode')
    return m === 'static' ? 'static' : 'interactive'
  })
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
  const [debouncedProps] = useDebouncedValue(propsValue, 350)
  const [debouncedHeight] = useDebouncedValue(heightValue, 350)
  const [debouncedMultiplex] = useDebouncedValue(multiplex, 350)
  const [debouncedPattern] = useDebouncedValue(patternValue, 350)
  const [imageStatus, setImageStatus] = useState<Partial<Record<string, 'loaded' | 'error'>>>({})

  function handleModeChange(v: string) {
    const m = v as Mode
    setMode(m)
    setSearchParams((prev) => { prev.set('mode', m); return prev }, { replace: true })
  }

  function handlePatternChange(v: string) {
    setPatternValue(v)
    setSearchParams((prev) => {
      if (v) prev.set('pattern', v); else prev.delete('pattern')
      return prev
    }, { replace: true })
  }

  const propsNumber = Number(propsValue)
  const heightNumber = Number(heightValue)
  const multiplexNumber = Number(debouncedMultiplex)

  // Fetch graph from API when multiplex > 1 in interactive mode
  const needsApiGraph = mode === 'interactive'
    && Number.isInteger(propsNumber) && Number.isInteger(heightNumber)
    && multiplexNumber > 1

  const apiGraphQuery = useQuery({
    queryKey: ['graph-json', debouncedProps, debouncedHeight, debouncedMultiplex],
    queryFn: () => fetchGraphJSON(Number(debouncedProps), Number(debouncedHeight), multiplexNumber),
    enabled: needsApiGraph,
  })

  const graphUrl = useMemo(() => {
    const propsNum = Number(debouncedProps)
    const heightNum = Number(debouncedHeight)
    const multiplexNum = Number(debouncedMultiplex)
    if (
      !Number.isFinite(propsNum) || !Number.isFinite(heightNum) || !Number.isFinite(multiplexNum)
      || propsNum < 1 || heightNum < 0 || multiplexNum < 1
    ) return ''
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
    () =>
      Object.entries(heightStates)
        .filter(([, s]) => s === HEIGHT_EXCLUDE)
        .map(([h]) => Number(h))
        .sort((a, b) => a - b),
    [heightStates],
  )

  // patternView: only for non-multiplex interactive graphs
  const patternView = mode === 'interactive' && multiplexNumber <= 1 && debouncedPattern.trim()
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

      <Box className={classes.wrapper}>
        {mode === 'interactive' ? (
          <JugglingLoaderSuspense message="Loading interactive graph...">
            {Number.isInteger(propsNumber) && Number.isInteger(heightNumber) ? (
              needsApiGraph && apiGraphQuery.isLoading ? (
                <JugglingLoader message="Fetching multiplex graph..." />
              ) : (
                <SiteswapStateGraph
                  balls={propsNumber}
                  height={heightNumber}
                  excludeHeights={excludeHeights}
                  data={needsApiGraph ? apiGraphQuery.data : undefined}
                  patternView={patternView}
                />
              )
            ) : (
              <Text size="sm" c="dimmed">Provide props and height to render the graph.</Text>
            )}
          </JugglingLoaderSuspense>
        ) : (
          <>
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
                  onLoad={() => setImageStatus((c) => ({ ...c, [graphUrl]: 'loaded' }))}
                  onError={() => setImageStatus((c) => ({ ...c, [graphUrl]: 'error' }))}
                />
              </Paper>
            ) : (
              <Text size="sm" c="dimmed">Provide props and height to render the graph.</Text>
            )}
          </>
        )}

        <Popover
          opened={settingsOpen}
          onChange={setSettingsOpen}
          position="bottom-end"
          withArrow
          shadow="md"
        >
          <Popover.Target>
            <Tooltip label="Graph settings" disabled={settingsOpen}>
              <ActionIcon
                className={classes.settingsBtn}
                style={settingsOpen ? { opacity: 1 } : undefined}
                size="input-md"
                variant="subtle"
                color="gray"
                aria-label="Graph settings"
                onClick={() => setSettingsOpen((o) => !o)}
              >
                <GearIcon size={15} />
              </ActionIcon>
            </Tooltip>
          </Popover.Target>
          <Popover.Dropdown>
            <Stack gap="sm" style={{ minWidth: 180 }}>
              <SegmentedControl
                value={mode}
                onChange={handleModeChange}
                size="xs"
                data={[
                  { label: 'Interactive', value: 'interactive' },
                  { label: 'Static', value: 'static' },
                ]}
              />
              <MultiplexInput value={multiplex} onChange={setMultiplex} />
            </Stack>
          </Popover.Dropdown>
        </Popover>
      </Box>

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
