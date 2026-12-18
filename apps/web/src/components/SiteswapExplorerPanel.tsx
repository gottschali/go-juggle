import {
  ActionIcon,
  Button,
  Card,
  Code,
  Group,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { FillIcon, OpenAsListIcon, PlayIcon, StopIcon, SwapSitesIcon } from '../icons'
import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  fetchDerive,
  fetchFillPatternGraph,
  fetchRepeatPattern,
  fetchSiteswapInfo,
  siteswapQueries,
  type PatternStep,
} from '../api/siteswap'
import { rootGraph, withEdge, withNode, type PatternGraph } from '../lib/patternGraph'
import { formatThrows, parseVanillaThrows } from '../lib/siteswapNotation'
import { SiteswapDiagram, type SwapAnimation } from './SiteswapDiagram'
import { draftLadder } from '../lib/ladderDraft'
import { SiteswapExplorerGraph } from './SiteswapExplorerGraph'
import { SiteswapPatternInput } from './SiteswapPatternInput'
import type { SiteswapConstraints } from '../lib/siteswapCompletions'
import { TEMPORARY_LIST_PATH, type TemporaryList } from '../lib/temporaryList'
import { dangerColor, invalidColor, primeColor, recordingColor } from '../colors'
import { Term } from './Term'
import { useTranslation, Trans } from 'react-i18next'
import i18next from 'i18next'
import { countOf } from '../lib/noun'

type ViewMode = 'circle' | 'arc'

interface Playback {
  steps: PatternStep[]
  index: number
  playing: boolean
}

const SWAP_ANIM_MS = 460
const SWAP_SETTLE_MS = 560
const REPEAT_STEP_MS = 680

function describeStep(step: PatternStep): string {
  if (step.type === 'repeat')
    return i18next.t('explorer.repeatBeforeK', {
      before: step.before,
      k: step.k,
      after: step.after,
    })
  return i18next.t('explorer.swapSitesBefore', {
    from: step.from,
    to: step.to,
    before: step.before,
    after: step.after,
  })
}

// A bare single throw (e.g. "3") is a period-1 pattern with only one site,
// so there's nothing to swap. Expand it to a period-N pattern of N identical
// throws instead, giving N sites around the circle.
function expandBareThrow(pattern: string): string {
  const throws = parseVanillaThrows(pattern)
  return throws?.length === 1 && throws[0] > 1 ? pattern.repeat(throws[0]) : pattern
}

// The workbench draws and swaps plain async patterns of one-character throws.
const startConstraints: SiteswapConstraints = { supports: [], height: '-24' }

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e))

export default function SiteswapExplorerPanel() {
  const { t } = useTranslation()
  const initial = expandBareThrow('3')
  // The pattern on the workbench, its throws on the beats the moves left them
  // on; currentId is the same pattern in canonical rotation, its node.
  const [working, setWorking] = useState(initial)
  const [rootPattern, setRootPattern] = useState(initial)
  const [graph, setGraph] = useState<PatternGraph>(() => rootGraph(initial))
  const [currentId, setCurrentId] = useState(initial)
  const [selection, setSelection] = useState<number[]>([])
  const [startInput, setStartInput] = useState('3')
  const [targetInput, setTargetInput] = useState('531')
  const [startError, setStartError] = useState('')
  const [message, setMessage] = useState('')
  const [view, setView] = useState<ViewMode>('circle')
  const [anim, setAnim] = useState<SwapAnimation | null>(null)
  const [animT, setAnimT] = useState(0)
  const [playback, setPlayback] = useState<Playback | null>(null)
  // The last derive or fill, to show as a temporary list (#92).
  const [result, setResult] = useState<Pick<
    TemporaryList,
    'title' | 'description' | 'patterns'
  > | null>(null)
  const navigate = useNavigate()

  // Drive the swap animation with requestAnimationFrame.
  useEffect(() => {
    if (!anim) return
    let raf: number
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / SWAP_ANIM_MS)
      setAnimT(t)
      if (t < 1) {
        raf = requestAnimationFrame(tick)
      } else {
        setAnim(null)
        setAnimT(0)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [anim])

  // A target is derived from the start by repeats and swaps: the same props,
  // a period that is a multiple of the start's. Whether one is reached the
  // search still decides.
  const targetConstraints = useMemo((): SiteswapConstraints => {
    const rootThrows = parseVanillaThrows(rootPattern) ?? []
    const sum = rootThrows.reduce((a, b) => a + b, 0)
    return rootThrows.length
      ? {
          ...startConstraints,
          props: sum / rootThrows.length,
          periodMultipleOf: rootThrows.length,
        }
      : startConstraints
  }, [rootPattern])
  const throws = useMemo(() => parseVanillaThrows(working) ?? [], [working])
  const period = throws.length
  const { data: info } = useQuery(siteswapQueries.info(working))
  const orbitCount = info?.site_orbits?.length ?? 0
  const patternCount = Object.keys(graph.nodes).length
  const playing = playback?.playing ?? false

  const pickSite = (site: number) => {
    if (playing) return
    setSelection((sel) =>
      sel.includes(site)
        ? sel.filter((s) => s !== site)
        : sel.length < 2
          ? [...sel, site]
          : [sel[1], site],
    )
  }

  const [from, to] = selection.length === 2 ? selection : [null, null]
  const hasPair = from !== null && to !== null
  const distance = hasPair ? (((to - from) % period) + period) % period : null
  // What swapping the two picked sites gives, or why it cannot be done.
  const swap = useQuery({
    ...siteswapQueries.swapSites(working, from ?? 0, to ?? 0),
    enabled: hasPair,
  })
  const swapPossible = hasPair && swap.isSuccess
  const preview = swapPossible ? swap.data : null

  const applyStep = (step: PatternStep) => {
    setGraph((g) => ({
      nodes: withNode(g.nodes, step.after),
      edges: withEdge(g.edges, currentId, step.after, step.type),
    }))
    setWorking(step.raw)
    setCurrentId(step.after)
    setSelection([])
  }

  const doSwap = () => {
    if (!preview || from === null || to === null) return
    const fromPattern = working
    applyStep(preview)
    setAnim({
      from,
      to,
      fromThrows: parseVanillaThrows(fromPattern) ?? [],
      key: `${currentId}-${from}-${to}-${Date.now()}`,
    })
  }

  const doRepeat = async (k: number) => {
    try {
      const step = await fetchRepeatPattern(working, k)
      setAnim(null)
      applyStep(step)
    } catch (e) {
      setMessage(errorMessage(e))
    }
  }

  const loadNode = (id: string) => {
    if (!graph.nodes[id] || playing) return
    setWorking(id)
    setCurrentId(id)
    setSelection([])
    setAnim(null)
  }

  const setStart = async () => {
    const pattern = expandBareThrow(startInput.trim().toLowerCase())
    try {
      const startInfo = await fetchSiteswapInfo(pattern)
      if (!startInfo.valid) {
        setStartError(startInfo.error || t('explorer.patternNotValid', { pattern }))
        return
      }
      const { after } = await fetchRepeatPattern(pattern, 1)
      setStartError('')
      setMessage('')
      setPlayback(null)
      setAnim(null)
      setRootPattern(after)
      setGraph(rootGraph(after))
      setWorking(after)
      setCurrentId(after)
      setSelection([])
    } catch (e) {
      setStartError(errorMessage(e))
    }
  }

  const doDerive = async () => {
    const target = targetInput.trim().toLowerCase()
    let steps: PatternStep[]
    try {
      steps = await fetchDerive(target, rootPattern)
    } catch (e) {
      setMessage(errorMessage(e))
      return
    }
    setGraph((g) => {
      let nodes = g.nodes
      let edges = g.edges
      for (const step of steps) {
        nodes = withNode(nodes, step.after)
        edges = withEdge(edges, step.before, step.after, step.type)
      }
      return { nodes, edges }
    })
    setWorking(rootPattern)
    setCurrentId(rootPattern)
    setSelection([])
    setAnim(null)
    const goal = steps.length ? steps[steps.length - 1].after : rootPattern
    const stepCount = countOf('step', steps.length)
    setMessage(
      steps.length
        ? t('explorer.stepsRootPatternGoal', {
            steps: stepCount,
            rootPattern,
            goal,
          })
        : t('explorer.alreadyGoal', { goal }),
    )
    setPlayback({ steps, index: 0, playing: steps.length > 0 })
    // The derivation's patterns in order, from the start to the target.
    const path = [rootPattern]
    for (const step of steps) {
      if (path[path.length - 1] !== step.after) path.push(step.after)
    }
    setResult({
      title: t('explorer.derivationGoal', { goal }),
      description: t('explorer.stepsRootPatternGoal', {
        steps: stepCount,
        rootPattern,
        goal,
      }),
      patterns: path,
    })
  }

  const stopPlayback = () => setPlayback((p) => (p ? { ...p, playing: false } : null))

  // Replay the derivation step by step: repeats jump, swaps animate. Every
  // state update runs from a timer so the effect body itself stays pure.
  useEffect(() => {
    if (!playback?.playing || playback.index >= playback.steps.length) return
    const step = playback.steps[playback.index]
    // Advancing past the last step ends the playback.
    const advance = (p: Playback | null) =>
      p && { ...p, index: p.index + 1, playing: p.index + 1 < p.steps.length }
    const timers: ReturnType<typeof setTimeout>[] = []
    const at = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms))
    if (step.type === 'repeat') {
      at(0, () => {
        setWorking(step.raw)
        setCurrentId(step.after)
        setSelection([])
        setAnim(null)
      })
      at(REPEAT_STEP_MS, () => setPlayback(advance))
    } else {
      at(0, () => {
        setWorking(step.before)
        setCurrentId(step.before)
        setSelection([step.from, step.to])
        setAnim(null)
      })
      at(SWAP_ANIM_MS, () => {
        setAnim({
          from: step.from,
          to: step.to,
          fromThrows: parseVanillaThrows(step.before) ?? [],
          key: `playback-${playback.index}-${Date.now()}`,
        })
        setWorking(step.raw)
      })
      at(SWAP_ANIM_MS + SWAP_SETTLE_MS, () => {
        setWorking(step.after)
        setCurrentId(step.after)
        setSelection([])
        setPlayback(advance)
      })
    }
    return () => timers.forEach(clearTimeout)
  }, [playback?.index, playback?.playing]) // eslint-disable-line react-hooks/exhaustive-deps

  const doFill = async () => {
    setPlayback(null)
    setAnim(null)
    let filled
    try {
      filled = await fetchFillPatternGraph(rootPattern, Object.keys(graph.nodes))
    } catch (e) {
      setMessage(errorMessage(e))
      return
    }
    setGraph((g) => {
      let nodes = g.nodes
      let edges = g.edges
      for (const node of filled.nodes) nodes = withNode(nodes, node)
      for (const edge of filled.edges) edges = withEdge(edges, edge.a, edge.b, edge.kind)
      return { nodes, edges }
    })
    setResult({
      title: t('explorer.patternsReachableRootPattern', {
        rootPattern,
      }),
      description: t('explorer.patternsPeriodCap', { cap: filled.cap, rootPattern }),
      patterns: filled.nodes,
    })
    const skipped = filled.skipped_periods
    setMessage(
      skipped.length
        ? t('explorer.filledGraphPeriodCap', { cap: filled.cap, periods: skipped.join(', ') })
        : t('explorer.filledGraphPeriod', {
            cap: filled.cap,
          }),
    )
  }

  const swapHint = () => {
    if (playing) {
      return (
        <Text size="xs" c={invalidColor} component="span">
          {t('explorer.playingStepIndex', {
            index: Math.min(playback!.index + 1, playback!.steps.length),
            length: playback!.steps.length,
          })}
        </Text>
      )
    }
    if (selection.length === 0) return t('explorer.selectTwoSites')
    if (selection.length === 1) return t('explorer.selectSecondSite')
    if (swapPossible) {
      return (
        <Text size="xs" component="span">
          {t('explorer.swappingSiteCount', { count: distance, from, to })}{' '}
          <Code fw={700}>{preview!.after}</Code>
        </Text>
      )
    }
    return (
      <Text size="xs" c={dangerColor} component="span">
        {swap.error ? errorMessage(swap.error) : null}
      </Text>
    )
  }

  return (
    <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
      <Card padding="md">
        <Stack gap="sm">
          <Group justify="space-between" align="baseline">
            <Text size="sm" fw={600} c="dimmed">
              {t('explorer.currentPattern')}
            </Text>
            <Code fz="xl" fw={700}>
              {working}
            </Code>
          </Group>
          <Group justify="space-between">
            <Group gap="sm">
              {info?.props !== undefined ? (
                <Text size="xs" c="dimmed">
                  {countOf('ball', info.props)}
                </Text>
              ) : null}
              <Text size="xs" c="dimmed">
                {t('common.periodValue', { period })}
              </Text>
              {info ? (
                <Text size="xs" c="dimmed">
                  {countOf('orbit', orbitCount)}
                </Text>
              ) : null}
            </Group>
            <SegmentedControl
              size="xs"
              value={view}
              onChange={(v) => setView(v as ViewMode)}
              data={[
                {
                  value: 'circle',
                  label: (
                    <>
                      <Trans
                        i18nKey="explorer.permutationCircle"
                        components={{ term: <Term id="permutation" link={false} /> }}
                      />
                    </>
                  ),
                },
                { value: 'arc', label: t('common.line') },
              ]}
            />
          </Group>

          <SiteswapDiagram
            model={draftLadder(throws)}
            shape={view === 'circle' ? 'circle' : 'line'}
            hands={1}
            selection={selection}
            onPickSite={pickSite}
            anim={anim}
            animT={animT}
          />

          <Group gap={6} justify="center">
            {throws.map((height, site) => (
              <Button
                key={site}
                size="compact-md"
                variant={selection.includes(site) ? 'filled' : 'default'}
                ff="monospace"
                onClick={() => pickSite(site)}
              >
                {formatThrows([height])}
              </Button>
            ))}
          </Group>

          <Group gap={8} wrap="nowrap" align="center">
            <Tooltip
              label={
                <Text size="xs" maw={220}>
                  <Trans i18nKey="explorer.orderSitesMatters">
                    The order of the sites matters. In{' '}
                    <Text component="span" ff="monospace" fw={700}>
                      42
                    </Text>
                    , swapping site 0 to 1 gives{' '}
                    <Text component="span" ff="monospace" fw={700}>
                      33
                    </Text>
                    , while 1 to 0 gives{' '}
                    <Text component="span" ff="monospace" fw={700}>
                      51
                    </Text>
                    .
                  </Trans>
                </Text>
              }
              multiline
              w={240}
            >
              <ActionIcon
                size="lg"
                variant="filled"
                color={primeColor}
                disabled={!swapPossible || playing}
                onClick={doSwap}
                aria-label={t('explorer.swapLandingSites')}
              >
                <SwapSitesIcon size={18} />
              </ActionIcon>
            </Tooltip>
            <Text size="xs" c="dimmed" component="div">
              {swapHint()}
            </Text>
          </Group>

          <Stack gap={4}>
            <Group gap="xs" align="flex-end">
              <SiteswapPatternInput
                value={startInput}
                onChange={setStartInput}
                constraints={startConstraints}
                label={t('explorer.startingPattern')}
              />
              <Button variant="default" onClick={setStart}>
                {t('common.startOver')}
              </Button>
            </Group>
            {startError ? (
              <Text size="xs" c={dangerColor}>
                {startError}
              </Text>
            ) : null}
            <Group gap="xs">
              <Text size="xs" c="dimmed">
                {t('explorer.repeat')}
              </Text>
              <Button
                size="compact-sm"
                variant="default"
                disabled={playing}
                onClick={() => doRepeat(2)}
              >
                {t('explorer.2Times')}
              </Button>
              <Button
                size="compact-sm"
                variant="default"
                disabled={playing}
                onClick={() => doRepeat(3)}
              >
                {t('explorer.3Times')}
              </Button>
            </Group>
          </Stack>
        </Stack>
      </Card>

      <Card padding="md">
        <Stack gap="sm" h="100%">
          <Text size="sm" fw={600} c="dimmed">
            {t('explorer.patternGraph')}
          </Text>

          <Group gap="xs" align="flex-end">
            <SiteswapPatternInput
              value={targetInput}
              onChange={setTargetInput}
              constraints={targetConstraints}
              label={t('explorer.targetPattern')}
            />
            {playing ? (
              <Button
                color={recordingColor}
                leftSection={<StopIcon size={13} />}
                onClick={stopPlayback}
              >
                {t('common.stop')}
              </Button>
            ) : (
              <Button leftSection={<PlayIcon size={13} />} onClick={doDerive}>
                {t('explorer.findSteps')}
              </Button>
            )}
            <Button
              variant="default"
              leftSection={<FillIcon size={13} />}
              disabled={playing}
              onClick={doFill}
              ml="auto"
            >
              {t('explorer.fillGraph')}
            </Button>
          </Group>
          {message ? (
            <Text size="sm" c="dimmed">
              {message}
            </Text>
          ) : null}
          {playback ? (
            <Stack gap={2} style={{ maxHeight: 96, overflowY: 'auto' }}>
              {playback.steps.map((step, i) => (
                <Text
                  key={i}
                  size="xs"
                  c={i > playback.index ? 'dimmed' : undefined}
                  fw={i === playback.index && playing ? 700 : undefined}
                >
                  {i + 1}. {describeStep(step)}
                </Text>
              ))}
            </Stack>
          ) : null}

          <Card padding={0} style={{ flex: 1, minHeight: 420 }}>
            <SiteswapExplorerGraph
              nodes={graph.nodes}
              edges={graph.edges}
              currentId={currentId}
              onSelectNode={loadNode}
            />
          </Card>
          <Group gap="md">
            <Text size="xs" c="dimmed">
              <span
                style={{
                  display: 'inline-block',
                  width: 16,
                  borderTop: '1px solid var(--mantine-color-dimmed)',
                  verticalAlign: 'middle',
                  marginRight: 4,
                }}
              />
              {t('explorer.swap')}
            </Text>
            <Text size="xs" c="dimmed">
              <span
                style={{
                  display: 'inline-block',
                  width: 16,
                  borderTop: '1px dashed var(--mantine-color-dimmed)',
                  verticalAlign: 'middle',
                  marginRight: 4,
                }}
              />
              {t('explorer.repeat')}
            </Text>
            <Text size="xs" c="dimmed" ml="auto">
              {countOf('pattern', patternCount)}
            </Text>
            <Tooltip
              label={result ? t('explorer.browseSavePatterns') : t('explorer.findStepsFill')}
            >
              <Button
                size="compact-xs"
                variant="light"
                leftSection={<OpenAsListIcon size={12} />}
                disabled={!result || playing}
                onClick={() =>
                  result &&
                  navigate(TEMPORARY_LIST_PATH, {
                    state: {
                      temporaryList: {
                        ...result,
                        source: {
                          label: t('explorer.siteswapExplorer'),
                          href: '/apps/explorer',
                        },
                      },
                    },
                  })
                }
              >
                {t('explorer.openList')}
              </Button>
            </Tooltip>
          </Group>
        </Stack>
      </Card>
    </SimpleGrid>
  )
}
