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
import { useLocation } from 'react-router-dom'
import { useNumberDraft } from '../hooks/useNumberDraft'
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
import { JugglingLoader, JugglingLoaderSuspense } from './JugglingLoader'
import { MultiplexInput } from './MultiplexInput'
import { PropsHeightInputs } from './PropsHeightInputs'
import { useDetectedSiteswap } from '../hooks/useDetectedSiteswap'
import { SiteswapPatternInput } from './SiteswapPatternInput'
import { dangerColor } from '../colors'
import { errorMessage } from '../api/auth'
import { Trans, useTranslation } from 'react-i18next'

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
    ? t(
        'stateGraph.chooseAStateFirstByTypingItOrClickingOne',
        'Choose a state first, by typing it or clicking one in the graph.',
      )
    : centreReach !== undefined && Number(distance) > centreReach
      ? centreReach === 0
        ? t('stateGraph.noThrowLeadsToOrFromThisState', 'No throw leads to or from this state.')
        : t('shared.everyStateConnectedToItIsWithinCount', {
            defaultValue_one:
              'Every state connected to it is within {{count}} throw: a larger distance shows nothing more.',
            defaultValue_other:
              'Every state connected to it is within {{count}} throws: a larger distance shows nothing more.',
            count: centreReach,
          })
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
  }

  // The pattern is traced in the graph as drawn: one with multiplex throws needs a multiplex setting to match.
  const patternView =
    mode === 'interactive' && debouncedPattern.trim() ? debouncedPattern.trim() : undefined

  const intro = (
    <Text size="sm" c="dimmed">
      <Trans
        i18nKey="stateGraph.stateGraphIntroduction"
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
          label={t('stateGraph.highlightPattern', 'Highlight pattern')}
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
                  {t('stateGraph.around', 'Around')}{' '}
                  <Term id="state">{t('stateGraph.state', 'state')}</Term>
                </>
              }
              hintLabel={t('stateGraph.aboutAroundState', 'About around state')}
              hint={t(
                'stateGraph.onlyTheStatesNearItAndTheTransitions',
                'Only the states near it, and the transitions between them. Empty shows the whole graph.',
              )}
            />
            <Autocomplete
              {...fieldHintProps(stateFieldId)}
              placeholder="111"
              data={stateSuggestions}
              limit={12}
              value={aroundState}
              error={
                unknownState
                  ? t('stateGraph.noSuchStateInThisGraph', 'No such state in this graph')
                  : undefined
              }
              onChange={(value) => void setAroundState(value)}
            />
          </Stack>
          <Stack gap={0}>
            <FieldLabel
              fieldId={distanceFieldId}
              label={t('stateGraph.maxDistance', 'Max distance')}
              hintLabel={t('stateGraph.aboutMaxDistance', 'About max distance')}
              hint={t(
                'stateGraph.throwsAwayFromThatStateInEitherDirection',
                'Throws away from that state, in either direction.',
              )}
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
          <JugglingLoaderSuspense
            message={t('stateGraph.loadingInteractiveGraph', 'Loading interactive graph...')}
          >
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
                  {t('shared.couldNotComputeTheStateGraph', 'Could not compute the state graph:')}{' '}
                  {errorMessage(graphQuery.error)}
                </Text>
              ) : (
                <JugglingLoader
                  message={t('shared.computingStateGraph', 'Computing state graph...')}
                />
              )
            ) : (
              <Text size="sm" c="dimmed">
                {t(
                  'stateGraph.providePropsAndHeightToRenderTheGraph',
                  'Provide props and height to render the graph.',
                )}
              </Text>
            )}
          </JugglingLoaderSuspense>
        ) : (
          <>
            {loadState === 'loading' ? (
              <JugglingLoader message={t('stateGraph.generatingGraph', 'Generating graph…')} />
            ) : null}

            {loadState === 'error' ? (
              <Alert
                color={dangerColor}
                title={t(
                  'stateGraph.couldNotLoadGraphFromServer',
                  'Could not load graph from server',
                )}
              >
                {t(
                  'stateGraph.makeSureTheBackendIsRunningAttemptedUrl',
                  'Make sure the backend is running. Attempted URL:',
                )}{' '}
                <Code>{graphUrl}</Code>
              </Alert>
            ) : null}

            {graphUrl ? (
              <Paper radius="md" p="sm">
                <Image
                  key={graphUrl}
                  src={graphUrl}
                  alt={t('stateGraph.siteswapStateGraph', 'Siteswap state graph')}
                  fit="contain"
                  onLoad={() => setImageStatus((c) => ({ ...c, [graphUrl]: 'loaded' }))}
                  onError={() => setImageStatus((c) => ({ ...c, [graphUrl]: 'error' }))}
                />
              </Paper>
            ) : (
              <Text size="sm" c="dimmed">
                {t(
                  'stateGraph.providePropsAndHeightToRenderTheGraph',
                  'Provide props and height to render the graph.',
                )}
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
            <Text fw={500}>{t('stateGraph.graphSettings', 'Graph settings')}</Text>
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
                  { label: t('stateGraph.interactive', 'Interactive'), value: 'interactive' },
                  { label: t('stateGraph.static', 'Static'), value: 'static' },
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
                  label={t('stateGraph.hideDeadEnds', 'Hide dead ends')}
                  description={t(
                    'stateGraph.withHeightsLeftOutHideTheStatesAndThrows',
                    'With heights left out, hide the states and throws no pattern can use any more',
                  )}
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
                  label={t('shared.sync', 'Sync')}
                  description={t(
                    'stateGraph.theGraphOfSyncPatternsWhereBothHands',
                    'The graph of sync patterns, where both hands throw together',
                  )}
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
