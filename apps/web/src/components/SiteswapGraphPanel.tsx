import {
  Alert,
  Center,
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
import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useNumberDraft } from '../hooks/useNumberDraft'
import { useWalkPlayback } from '../hooks/useWalkPlayback'
import { useUrlState } from '../lib/urlState'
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
import { JugglingLoader } from './JugglingLoader'
import { MultiplexInput } from './MultiplexInput'
import { PropsHeightInputs } from './PropsHeightInputs'
import { useDetectedSiteswap } from '../hooks/useDetectedSiteswap'
import { SiteswapPatternInput } from './SiteswapPatternInput'
import { inStateGraph, type SiteswapConstraints } from '../lib/siteswapCompletions'
import { dangerColor } from '../colors'
import { errorMessage } from '../api/auth'
import { Trans, useTranslation } from 'react-i18next'
import { noun } from '../lib/noun'
import { loadingText, failedText } from '../lib/translationText'

const SiteswapStateGraph = lazy(() =>
  import('./SiteswapStateGraph').then((m) => ({ default: m.SiteswapStateGraph })),
)

/** The graph while it is on its way, in the room it will take (graphHeight there). */
function GraphLoader({ message }: { message: string }) {
  return (
    <Center w="100%" mah={480} style={{ aspectRatio: 1 }}>
      <JugglingLoader message={message} />
    </Center>
  )
}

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
  const { t } = useTranslation()
  const location = useLocation()
  // The graph's settings are in the address, so back, a reload and a link
  // come back to the same graph (src/lib/urlState.ts).
  const [mode, setMode] = useUrlState('graphMode')
  const [layout, setLayout] = useUrlState('graphLayout')
  const [forceConfig, setForceConfig] = useState<ForceConfig>(loadForceConfig)
  const [props, setProps] = useUrlState('graphProps')
  const [propsValue, setPropsValue] = useNumberDraft(props, (n) => void setProps(n))
  const [height, setHeight] = useUrlState('graphHeight')
  const [heightValue, setHeightValue] = useNumberDraft(height, (n) => void setHeight(n))
  const [multiplexCount, setMultiplexCount] = useUrlState('graphMultiplex')
  const [multiplex, setMultiplex] = useNumberDraft(multiplexCount, (n) => void setMultiplexCount(n))
  // Null until chosen: a sync pattern in the address then opens the sync graph.
  const [syncChoice, setSyncChoice] = useUrlState('graphSync')
  const [patternValue, setPatternValue] = useUrlState('pattern')
  // Only the states within a number of throws of one state, to keep a big graph readable.
  const [aroundState, setAroundState] = useUrlState('graphState')
  const [distanceCount, setDistanceCount] = useUrlState('graphDistance')
  const [distance, setDistance] = useNumberDraft(distanceCount, (n) => void setDistanceCount(n))
  const [heightStates, setHeightStates] = useState<Record<number, HeightState>>({})
  const [throwStates, setThrowStates] = useState<Record<string, HeightState>>({})
  const [hideDeadEnds, setHideDeadEnds] = useState(true)
  // The algorithm is in the address; what it was given (start states) is not.
  const [algorithmId, setAlgorithmId] = useUrlState('graphAlgorithm')
  const [algorithmInputs, setAlgorithmInputs] = useState<GraphAlgorithmOptions>(
    DEFAULT_GRAPH_ALGORITHM_OPTIONS,
  )
  const chosenAlgorithm = useMemo(
    () => ({ ...algorithmInputs, algorithm: algorithmId }),
    [algorithmInputs, algorithmId],
  )
  const setChosenAlgorithm = (options: GraphAlgorithmOptions) => {
    setAlgorithmInputs(options)
    void setAlgorithmId(options.algorithm)
  }
  // A pattern in the address (Open in, a link) sets the graph that contains
  // it, once, unless the address already says which graph (back to a graph
  // whose size was changed).
  const [linkedPattern] = useState(patternValue)
  const { info: linkedInfo } = useDetectedSiteswap(linkedPattern, 0)
  const sync = syncChoice ?? Boolean(linkedInfo?.flags?.Sync)
  const opened = new URLSearchParams(location.search)
  const fitted = useRef(opened.has('props') || opened.has('height'))
  useEffect(() => {
    if (fitted.current || !linkedInfo?.props || !linkedInfo.max_height) return
    fitted.current = true
    void setProps(linkedInfo.props)
    void setHeight(Math.max(linkedInfo.max_height, 1))
    void setMultiplexCount(Math.max(linkedInfo.multiplex ?? 1, 1))
  }, [linkedInfo, setProps, setHeight, setMultiplexCount])
  const [debouncedProps] = useDebouncedValue(propsValue, 350)
  const [debouncedHeight] = useDebouncedValue(heightValue, 350)
  const [debouncedMultiplex] = useDebouncedValue(multiplex, 350)
  const [debouncedPattern] = useDebouncedValue(patternValue, 350)
  const [imageStatus, setImageStatus] = useState<Partial<Record<string, 'loaded' | 'error'>>>({})

  function handleModeChange(v: string) {
    void setMode(v as Mode)
  }

  function handleLayoutChange(v: string) {
    void setLayout(v as LayoutId)
  }

  useEffect(() => {
    if (typeof window === 'undefined') return
    window.localStorage.setItem(FORCE_CONFIG_STORAGE_KEY, JSON.stringify(forceConfig))
  }, [forceConfig])

  function handleSyncChange(on: boolean) {
    void setSyncChoice(on)
  }

  function handlePatternChange(v: string) {
    void setPatternValue(v)
    // A sync pattern walks the sync graph, any other the async one: typing
    // one opens its graph. Sync notation opens with its first pair.
    const typedSync = v.trim().startsWith('(')
    if (v.trim() && typedSync !== sync) void setSyncChoice(typedSync)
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
    ? t('graph.chooseStateFirst')
    : centreReach !== undefined && Number(distance) > centreReach
      ? centreReach === 0
        ? t('graph.noThrowLeads')
        : t('graph.stateConnectedWithin', { count: centreReach })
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
  // The pattern field takes the app's notation, sync and multiplex, and
  // suggests what the graph as drawn has a walk for.
  const patternConstraints = useMemo(
    (): SiteswapConstraints => ({
      ...inStateGraph(Number(debouncedProps), Number(debouncedHeight), drawnGraph),
      multiplex: syncGraph ? 1 : multiplexNumber,
    }),
    [debouncedProps, debouncedHeight, drawnGraph, syncGraph, multiplexNumber],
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
  // A random walk plays out in the graph as it is made; any other can be played.
  const playback = useWalkPlayback(walk, algorithmOptions.algorithm === 'random-walk')
  const overlay = useMemo(
    () => (walk && drawnGraph ? walkOverlay(walk, drawnGraph, playback.position) : undefined),
    [walk, drawnGraph, playback.position],
  )
  const marked = useMemo(() => {
    if (!algorithmOptions.algorithm) return undefined
    // Part way through, the state the walk is in; otherwise what the options picked.
    return walk && playback.position < playback.length
      ? [walk.walk[playback.position]]
      : markedStates(algorithmOptions, walk)
  }, [algorithmOptions, walk, playback.position, playback.length])
  const drawnStates = useMemo(() => (drawnGraph?.nodes ?? []).map((n) => n.id), [drawnGraph])

  function handleAlgorithmChange(options: GraphAlgorithmOptions) {
    setChosenAlgorithm(options)
  }

  // The pattern is traced in the graph as drawn: one with multiplex throws needs a multiplex setting to match.
  const patternView =
    mode === 'interactive' && debouncedPattern.trim() ? debouncedPattern.trim() : undefined

  const intro = (
    <Text size="sm" c="dimmed">
      <Trans
        i18nKey="graph.stateGraphNode"
        components={{
          graph: <Term id="state-graph" />,
          state: <Term id="state" />,
          transition: <Term id="transition" />,
        }}
      />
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
          label={t('graph.highlightPattern')}
          value={patternValue}
          onChange={handlePatternChange}
          constraints={patternConstraints}
        />
      ) : null}

      {mode === 'interactive' ? (
        <Group align="flex-start" grow>
          <Stack gap={0}>
            <FieldLabel
              fieldId={stateFieldId}
              label={
                <>
                  {t('graph.around')} <Term id="state">{noun('state', 1)}</Term>
                </>
              }
              hintLabel={t('graph.aroundState')}
              hint={t('graph.statesNearTransitions')}
            />
            <Autocomplete
              {...fieldHintProps(stateFieldId)}
              placeholder="111"
              data={stateSuggestions}
              limit={12}
              value={aroundState}
              error={unknownState ? t('graph.noStateGraph') : undefined}
              onChange={(value) => void setAroundState(value)}
            />
          </Stack>
          <Stack gap={0}>
            <FieldLabel
              fieldId={distanceFieldId}
              label={t('graph.maxDistance')}
              hintLabel={t('graph.aboutMax')}
              hint={t('graph.throwsAwayState')}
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
              onChange={setDistance}
            />
          </Stack>
        </Group>
      ) : null}

      <Stack gap="sm">
        {intro}
        {mode === 'interactive' ? (
          <Suspense fallback={<GraphLoader message={loadingText(t('graph.interactiveGraph'))} />}>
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
                    void setAroundState(id.replace(/0+$/, ''))
                  }}
                />
              ) : graphQuery.isError ? (
                <Text size="sm" c={dangerColor}>
                  {t('common.computeStateFailed')} {errorMessage(graphQuery.error)}
                </Text>
              ) : (
                <GraphLoader message={t('common.computingStateGraph')} />
              )
            ) : (
              <Text size="sm" c="dimmed">
                {t('graph.providePropsHeight')}
              </Text>
            )}
          </Suspense>
        ) : (
          <>
            {loadState === 'loading' ? (
              <JugglingLoader message={t('graph.generatingGraph')} />
            ) : null}

            {loadState === 'error' ? (
              <Alert color={dangerColor} title={failedText('load', t('graph.graphFromServer'))}>
                {t('graph.makeSureBackend')} <Code>{graphUrl}</Code>
              </Alert>
            ) : null}

            {graphUrl ? (
              <Paper radius="md" p="sm">
                <Image
                  key={graphUrl}
                  src={graphUrl}
                  alt={t('graph.siteswapStateGraph')}
                  fit="contain"
                  onLoad={() => setImageStatus((c) => ({ ...c, [graphUrl]: 'loaded' }))}
                  onError={() => setImageStatus((c) => ({ ...c, [graphUrl]: 'error' }))}
                />
              </Paper>
            ) : (
              <Text size="sm" c="dimmed">
                {t('graph.providePropsHeight')}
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
            playback={playback}
          />
        ) : null}
        <Paper p="sm">
          <Stack gap="sm">
            <Text fw={500}>{t('graph.settings')}</Text>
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
                  { label: t('graph.interactive'), value: 'interactive' },
                  { label: t('graph.static'), value: 'static' },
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
                  label={t('graph.hideDeadEnds')}
                  description={t('graph.heightsLeftHide')}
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
                  label={t('common.sync')}
                  description={t('graph.syncPatterns')}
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
