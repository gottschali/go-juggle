import {
  Alert,
  Code,
  Group,
  Image,
  NumberInput,
  Paper,
  SegmentedControl,
  Stack,
  Switch,
  Text,
  Autocomplete,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useMutation, useQuery } from '@tanstack/react-query'
import { lazy, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiUrl } from '../api/client'
import { siteswapQueries } from '../api/siteswap'
import { ForceExpertPanel } from '../graph/expert/ForceExpertPanel'
import {
  DEFAULT_FORCE_CONFIG,
  isValidForceConfig,
  type ForceConfig,
} from '../graph/expert/ForceConfig'
import { LAYOUT_OPTIONS } from '../graph/layouts/registry'
import type { LayoutId } from '../graph/layouts/types'
import { HEIGHT_EXCLUDE, HeightFilter } from './filters/HeightFilter'
import type { HeightState } from './filters/HeightFilter'
import { heightsForState } from '../lib/heightStates'
import {
  DEFAULT_GRAPH_ALGORITHM_OPTIONS,
  isGraphAlgorithmId,
  keepStatesIn,
  markedStates,
  pickState,
  picksStates,
  runGraphAlgorithm,
  walkOverlay,
  type GraphAlgorithmOptions,
} from '../lib/graphAlgorithms'
import {
  neighbourhood,
  reach,
  multiplexThrows,
  withoutHeights,
  type StateGraphData,
} from '../lib/siteswapStateGraph'
import { FieldLabel } from './FieldLabel'
import { fieldHintProps } from '../lib/fieldHint'
import { GraphAlgorithmPanel } from './GraphAlgorithmPanel'
import { Term } from './Term'
import { JugglingLoader, JugglingLoaderSuspense } from './JugglingLoader'
import { MultiplexInput } from './MultiplexInput'
import { PropsHeightInputs } from './PropsHeightInputs'
import { useDetectedSiteswap } from '../hooks/useDetectedSiteswap'
import { SiteswapPatternInput } from './SiteswapPatternInput'
import { dangerColor } from '../colors'
import { errorMessage } from '../api/auth'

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

export default function SiteswapGraphPanel() {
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
  // Null until chosen: a sync pattern in the address then opens the sync graph.
  const [syncChoice, setSyncChoice] = useState<boolean | null>(() =>
    searchParams.get('sync') === '1' ? true : null,
  )
  const [patternValue, setPatternValue] = useState(() => searchParams.get('pattern') ?? '')
  // Only the states within a number of throws of one state, to keep a big graph readable.
  const [aroundState, setAroundState] = useState(() => searchParams.get('state') ?? '')
  const [distance, setDistance] = useState<number | string>(() => {
    const d = Number(searchParams.get('distance'))
    return Number.isInteger(d) && d >= 1 ? d : 2
  })
  const [heightStates, setHeightStates] = useState<Record<number, HeightState>>({})
  const [throwStates, setThrowStates] = useState<Record<string, HeightState>>({})
  const [hideDeadEnds, setHideDeadEnds] = useState(true)
  const [chosenAlgorithm, setChosenAlgorithm] = useState<GraphAlgorithmOptions>(() => {
    const algorithm = searchParams.get('algorithm')
    return {
      ...DEFAULT_GRAPH_ALGORITHM_OPTIONS,
      algorithm: isGraphAlgorithmId(algorithm) ? algorithm : null,
    }
  })
  // A pattern in the address (Open in, a link) sets the graph that contains it, once.
  const [linkedPattern] = useState(() => searchParams.get('pattern') ?? '')
  const { info: linkedInfo } = useDetectedSiteswap(linkedPattern, 0)
  const sync = syncChoice ?? Boolean(linkedInfo?.flags?.Sync)
  const fitted = useRef(false)
  useEffect(() => {
    if (fitted.current || !linkedInfo?.props || !linkedInfo.max_height) return
    fitted.current = true
    setPropsValue(linkedInfo.props)
    setHeightValue(Math.max(linkedInfo.max_height, 1))
    setMultiplex(Math.max(linkedInfo.multiplex ?? 1, 1))
  }, [linkedInfo])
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

  function handleSyncChange(on: boolean) {
    setSyncChoice(on)
    setSearchParams(
      (prev) => {
        if (on) prev.set('sync', '1')
        else prev.delete('sync')
        return prev
      },
      { replace: true },
    )
  }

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

  function setParam(key: string, value: string) {
    setSearchParams(
      (prev) => {
        if (value) prev.set(key, value)
        else prev.delete(key)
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

  // Solo sync patterns have a graph of their own, of pairs of throws.
  const syncGraph = sync && mode === 'interactive'
  const asyncGraphQuery = useQuery({
    ...siteswapQueries.graph(Number(debouncedProps), Number(debouncedHeight), multiplexNumber),
    enabled: wantsGraph && !syncGraph,
  })
  const syncGraphQuery = useQuery({
    ...siteswapQueries.syncGraph(Number(debouncedProps), Number(debouncedHeight)),
    enabled: wantsGraph && syncGraph,
  })
  const graphQuery = syncGraph ? syncGraphQuery : asyncGraphQuery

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

  // The graph, cut down to the neighbourhood of the chosen state when there is one.
  const wantedState = aroundState.trim().replace(/0+$/, '')
  const centre = useMemo(
    () =>
      wantedState && graphQuery.data
        ? graphQuery.data.nodes.find((n) => n.id.replace(/0+$/, '') === wantedState)?.id
        : undefined,
    [wantedState, graphQuery.data],
  )
  const centreReach = useMemo(
    () => (centre && graphQuery.data ? reach(graphQuery.data, centre) : undefined),
    [centre, graphQuery.data],
  )
  const stateFieldId = useId()
  const distanceNote = !centre
    ? 'Choose a state first, by typing it or clicking one in the graph.'
    : centreReach !== undefined && Number(distance) > centreReach
      ? centreReach === 0
        ? 'No throw leads to or from this state.'
        : `Every state connected to it is within ${centreReach} ${centreReach === 1 ? 'throw' : 'throws'}: a larger distance shows nothing more.`
      : undefined
  const distanceFieldId = useId()
  const shownGraph = useMemo(() => {
    if (!graphQuery.data) return undefined
    const depth = Number(distance)
    return centre && Number.isInteger(depth) && depth >= 1
      ? neighbourhood(graphQuery.data, centre, depth)
      : graphQuery.data
  }, [graphQuery.data, centre, distance])
  // Every state of the graph, as the suggestions for the field.
  const stateSuggestions = useMemo(
    () => [...new Set((graphQuery.data?.nodes ?? []).map((n) => n.id.replace(/0+$/, '')))],
    [graphQuery.data],
  )
  const unknownState = wantedState !== '' && graphQuery.data !== undefined && !centre

  const excludeHeights = useMemo(
    () => heightsForState(heightStates, HEIGHT_EXCLUDE),
    [heightStates],
  )

  const throwChips = useMemo(() => (shownGraph ? multiplexThrows(shownGraph) : []), [shownGraph])
  const excludeThrows = useMemo(
    () => throwChips.filter((label) => throwStates[label] === HEIGHT_EXCLUDE),
    [throwChips, throwStates],
  )

  // The algorithms run on the graph as drawn, and a result is for the options
  // and the graph it was run on: changing either puts it away.
  const drawnGraph = useMemo(
    () => shownGraph && withoutHeights(shownGraph, excludeHeights, hideDeadEnds, excludeThrows),
    [shownGraph, excludeHeights, hideDeadEnds, excludeThrows],
  )
  const algorithmOptions = useMemo(
    () => keepStatesIn(chosenAlgorithm, drawnGraph),
    [chosenAlgorithm, drawnGraph],
  )
  const algorithmRun = useMutation({
    mutationFn: ({ options, graph }: { options: GraphAlgorithmOptions; graph: StateGraphData }) =>
      runGraphAlgorithm(options, graph),
  })
  const runIsCurrent =
    algorithmRun.variables?.options === algorithmOptions &&
    algorithmRun.variables.graph === drawnGraph
  const walk = runIsCurrent ? algorithmRun.data : undefined
  const overlay = useMemo(
    () => (walk && drawnGraph ? walkOverlay(walk, drawnGraph) : undefined),
    [walk, drawnGraph],
  )
  const marked = useMemo(
    () => (algorithmOptions.algorithm ? markedStates(algorithmOptions, walk) : undefined),
    [algorithmOptions, walk],
  )
  const drawnStates = useMemo(() => (drawnGraph?.nodes ?? []).map((n) => n.id), [drawnGraph])

  function handleAlgorithmChange(options: GraphAlgorithmOptions) {
    setChosenAlgorithm(options)
    setParam('algorithm', options.algorithm ?? '')
  }

  // The pattern is traced in the graph as drawn: one with multiplex throws needs a multiplex setting to match.
  const patternView =
    mode === 'interactive' && debouncedPattern.trim() ? debouncedPattern.trim() : undefined

  const intro = (
    <Text size="sm" c="dimmed">
      In the <Term id="state-graph">state graph</Term> every node is a <Term id="state">state</Term>{' '}
      and every edge a <Term id="transition">transition</Term>: the throw that takes you from one
      state to the next. Click a state to look only at its surroundings.
    </Text>
  )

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
          appId="graph"
          label="Highlight pattern"
          value={patternValue}
          onChange={handlePatternChange}
        />
      ) : null}

      {mode === 'interactive' ? (
        <Group align="flex-start" grow>
          <Stack gap={0}>
            <FieldLabel
              fieldId={stateFieldId}
              label={
                <>
                  Around <Term id="state">state</Term>
                </>
              }
              hintLabel="About around state"
              hint="Only the states near it, and the transitions between them. Empty shows the whole graph."
            />
            <Autocomplete
              {...fieldHintProps(stateFieldId)}
              placeholder="111"
              data={stateSuggestions}
              limit={12}
              value={aroundState}
              error={unknownState ? 'No such state in this graph' : undefined}
              onChange={(value) => {
                setAroundState(value)
                setParam('state', value.trim())
              }}
            />
          </Stack>
          <Stack gap={0}>
            <FieldLabel
              fieldId={distanceFieldId}
              label="Max distance"
              hintLabel="About max distance"
              hint="Throws away from that state, in either direction."
            />
            <NumberInput
              {...fieldHintProps(distanceFieldId)}
              // Disabled until there is a state, and quiet once a larger distance
              // stops changing the graph, so it does not look broken.
              description={distanceNote}
              inputWrapperOrder={['label', 'input', 'description', 'error']}
              min={1}
              max={10}
              value={distance}
              disabled={!centre}
              onChange={(v) => {
                setDistance(v)
                setParam('distance', v === '' || Number(v) === 2 ? '' : String(v))
              }}
            />
          </Stack>
        </Group>
      ) : null}

      <Stack gap="sm">
        {intro}
        {mode === 'interactive' ? (
          <JugglingLoaderSuspense message="Loading interactive graph...">
            {wantsGraph ? (
              shownGraph ? (
                <SiteswapStateGraph
                  excludeHeights={excludeHeights}
                  excludeThrows={excludeThrows}
                  hideDeadEnds={hideDeadEnds}
                  data={shownGraph}
                  patternView={patternView}
                  layout={layout}
                  forceConfig={forceConfig}
                  readOnly={algorithmOptions.algorithm !== null}
                  markedStates={marked}
                  highlightEdges={overlay?.highlightEdges}
                  visited={overlay?.visited}
                  onStateClick={(id) => {
                    if (picksStates(algorithmOptions)) {
                      setChosenAlgorithm(pickState(algorithmOptions, id))
                      return
                    }
                    const trimmed = id.replace(/0+$/, '')
                    setAroundState(trimmed)
                    setParam('state', trimmed)
                  }}
                />
              ) : graphQuery.isError ? (
                <Text size="sm" c={dangerColor}>
                  Could not compute the state graph: {errorMessage(graphQuery.error)}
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
              <Paper radius="md" p="sm">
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
        {wantsGraph && !graphQuery.isError ? (
          <GraphAlgorithmPanel
            options={algorithmOptions}
            onChange={handleAlgorithmChange}
            states={drawnStates}
            onRun={() => {
              if (drawnGraph) algorithmRun.mutate({ options: algorithmOptions, graph: drawnGraph })
            }}
            running={!drawnGraph || (runIsCurrent && algorithmRun.isPending)}
            error={
              runIsCurrent && algorithmRun.error ? errorMessage(algorithmRun.error) : undefined
            }
            walk={walk}
          />
        ) : null}
        <Paper p="sm">
          <Stack gap="sm">
            <Text fw={500}>Graph settings</Text>
            <Stack gap="sm">
              {mode === 'interactive' && Number.isInteger(heightNumber) && heightNumber >= 0 ? (
                <HeightFilter
                  withMust={false}
                  min={0}
                  max={heightNumber}
                  states={heightStates}
                  onSetState={(h, s) => setHeightStates((prev) => ({ ...prev, [h]: s }))}
                  onReset={() => {
                    setHeightStates({})
                    setThrowStates({})
                  }}
                  multiplexThrows={throwChips}
                  multiplexStates={throwStates}
                  onSetMultiplexState={(label, s) =>
                    setThrowStates((prev) => ({ ...prev, [label]: s }))
                  }
                />
              ) : null}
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
              {mode === 'interactive' ? (
                <Switch
                  size="xs"
                  label="Sync"
                  description="The graph of sync patterns, where both hands throw together"
                  checked={sync}
                  onChange={(e) => handleSyncChange(e.currentTarget.checked)}
                />
              ) : null}
              {syncGraph ? null : <MultiplexInput value={multiplex} onChange={setMultiplex} />}
            </Stack>
          </Stack>
        </Paper>
      </Stack>
    </Stack>
  )
}
