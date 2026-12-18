import { capitalizeFirst } from '../lib/translationText'
import {
  ActionIcon,
  Alert,
  Button,
  Code,
  Group,
  MultiSelect,
  NumberInput,
  Paper,
  SegmentedControl,
  Select,
  Slider,
  Switch,
  Stack,
  TagsInput,
  Text,
  Tooltip,
} from '@mantine/core'
import type { GraphWalk } from '../api/siteswap'
import { dangerColor } from '../colors'
import type { WalkPlayback } from '../hooks/useWalkPlayback'
import { PauseIcon, PlayIcon } from '../icons'
import {
  canRun,
  GRAPH_ALGORITHMS,
  isGraphAlgorithmId,
  MAX_RANDOM_WALK_STEPS,
  type GraphAlgorithmOptions,
} from '../lib/graphAlgorithms'
import { SiteswapLink } from './SiteswapLink'
import { Term } from './Term'
import { useTranslation, Trans } from 'react-i18next'
import { noun } from '../lib/noun'

function WalkSummary({ walk }: { walk: GraphWalk }) {
  const { t } = useTranslation()
  const throws = walk.throws.length
  const between = (walk.parts ?? [])
    .filter((p) => p.kind === 'transition')
    .reduce((sum, p) => sum + (p.end - p.start), 0)
  const shape = walk.closed
    ? t('graph.algorithm.siteswapCountThrows', { count: throws })
    : t('graph.algorithm.walkCountThrows', {
        count: throws,
        val: walk.walk[0],
        walk: walk.walk[walk.walk.length - 1],
      })
  return (
    <Text size="sm">
      {walk.repeated > 0
        ? t('graph.algorithm.shapeRepeating', { shape, count: walk.repeated })
        : t('common.sentence', { text: shape })}
      {walk.parts
        ? t('graph.algorithm.betweenThemPatterns', {
            between,
          })
        : null}
    </Text>
  )
}

function WalkResult({ walk }: { walk: GraphWalk }) {
  const { t } = useTranslation()
  if (walk.throws.length === 0) {
    return (
      <Text size="sm" c="dimmed">
        {t('graph.algorithm.alreadyNoThrows')}
      </Text>
    )
  }
  return (
    <Stack gap={4}>
      <WalkSummary walk={walk} />
      {walk.pattern ? (
        <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
          <SiteswapLink pattern={walk.pattern} />
        </Text>
      ) : (
        <Code block style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {walk.throws.join('')}
        </Code>
      )}
      {walk.parts ? (
        <Group gap={6}>
          {walk.parts.map((part) =>
            part.kind === 'pattern' ? (
              <Code key={part.start}>{part.notation}</Code>
            ) : (
              <Text key={part.start} size="xs" c="dimmed">
                → {part.notation} →
              </Text>
            ),
          )}
        </Group>
      ) : null}
      <Text size="xs" c="dimmed">
        {walk.repeated > 0
          ? t('graph.algorithm.transitionsTakesOnce')
          : t('graph.algorithm.walkStandsGraph')}
      </Text>
    </Stack>
  )
}

/** Plays the walk in the graph step by step, or steps through it by hand. */
function WalkPlayer({ playback }: { playback: WalkPlayback }) {
  const { position, length, playing, toggle, seek } = playback
  const label = playing
    ? 'Pause the walk'
    : position >= length
      ? 'Play the walk again'
      : 'Play the walk'
  return (
    <Group gap="xs" wrap="nowrap">
      <Tooltip label={label}>
        <ActionIcon variant="light" aria-label={label} onClick={toggle}>
          {playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
        </ActionIcon>
      </Tooltip>
      <Slider
        flex={1}
        size="sm"
        min={0}
        max={length}
        step={1}
        value={position}
        onChange={seek}
        label={null}
        thumbLabel="Step of the walk"
      />
      <Text size="xs" c="dimmed" miw={48} ta="right">
        {position} / {length}
      </Text>
    </Group>
  )
}

export interface GraphAlgorithmPanelProps {
  /** What is chosen; the page keeps it, because clicks in the graph change it too. */
  options: GraphAlgorithmOptions
  onChange: (options: GraphAlgorithmOptions) => void
  /** The states of the graph as drawn, to choose from. */
  states: string[]
  onRun: () => void
  /** Run has to wait: the graph is still being computed, or an algorithm is on the current options. */
  running?: boolean
  /** Why the last run failed. */
  error?: string
  /** The result of the current options, once run. */
  walk?: GraphWalk
  /** Where the walk is being played in the graph; without it the walk is only listed. */
  playback?: WalkPlayback
}

/**
 * Chooses an algorithm to run on the state graph as drawn, with its options, and
 * shows the result. The page draws the result in the graph (`walkOverlay`).
 */
export function GraphAlgorithmPanel({
  options,
  onChange,
  states,
  onRun,
  running,
  error,
  walk,
  playback,
}: GraphAlgorithmPanelProps) {
  const { t } = useTranslation()
  const chosen = GRAPH_ALGORITHMS.find((a) => a.value === options.algorithm)
  return (
    <Paper p="sm">
      <Stack gap="sm">
        <Text fw={500}>{t('graph.algorithm.algorithms')}</Text>
        <Select
          label={t('graph.algorithm.runGraph')}
          description={chosen?.description}
          placeholder={t('graph.algorithm.chooseAlgorithm')}
          clearable
          data={GRAPH_ALGORITHMS.map(({ value, label }) => ({ value, label }))}
          value={options.algorithm}
          onChange={(value) =>
            onChange({ ...options, algorithm: isGraphAlgorithmId(value) ? value : null })
          }
        />

        {options.algorithm === 'edge-cover' ? (
          <>
            <SegmentedControl
              size="xs"
              aria-label={t('graph.algorithm.kindWalk')}
              value={options.open ? 'open' : 'closed'}
              onChange={(v) => onChange({ ...options, open: v === 'open' })}
              data={[
                { label: t('graph.algorithm.closedSiteswap'), value: 'closed' },
                {
                  label: t('graph.algorithm.openStartEnd'),
                  value: 'open',
                },
              ]}
            />
            {options.open ? null : (
              <Select
                label={
                  <>
                    {t('common.start')} <Term id="state">{noun('state', 1)}</Term>
                  </>
                }
                description={t('graph.algorithm.hint')}
                placeholder={capitalizeFirst(t('common.groundState'))}
                searchable
                clearable
                limit={12}
                data={states}
                value={options.start || null}
                onChange={(value) => onChange({ ...options, start: value ?? '' })}
              />
            )}
          </>
        ) : null}

        {options.algorithm === 'random-walk' ? (
          <>
            <SegmentedControl
              size="xs"
              aria-label={t('graph.algorithm.kindWalk')}
              value={options.open ? 'open' : 'closed'}
              onChange={(v) => onChange({ ...options, open: v === 'open' })}
              data={[
                { label: t('graph.algorithm.closedSiteswap'), value: 'closed' },
                { label: t('graph.algorithm.openEndsAnywhere'), value: 'open' },
              ]}
            />
            {options.open ? null : (
              <Switch
                label={t('graph.algorithm.untilBack')}
                checked={options.untilBack}
                onChange={(e) => onChange({ ...options, untilBack: e.currentTarget.checked })}
              />
            )}
            {options.untilBack && !options.open ? null : (
              <NumberInput
                label={t('graph.algorithm.throwsLabel')}
                description={
                  options.open
                    ? t('graph.algorithm.howManySteps')
                    : t('graph.algorithm.howManyThrows')
                }
                min={1}
                max={MAX_RANDOM_WALK_STEPS}
                allowDecimal={false}
                clampBehavior="strict"
                value={options.steps}
                onChange={(value) =>
                  onChange({ ...options, steps: typeof value === 'number' ? value : 0 })
                }
              />
            )}
            <Select
              label={
                <Trans
                  i18nKey="graph.algorithm.startState"
                  components={{ term: <Term id="state" /> }}
                />
              }
              description={t('graph.algorithm.hint')}
              placeholder={capitalizeFirst(t('common.groundState'))}
              searchable
              clearable
              limit={12}
              data={states}
              value={options.start || null}
              onChange={(value) => onChange({ ...options, start: value ?? '' })}
            />
          </>
        ) : null}

        {options.algorithm === 'transition' ? (
          <>
            <SegmentedControl
              size="xs"
              aria-label={t('graph.algorithm.whatJoin')}
              value={options.source}
              onChange={(v) =>
                onChange({ ...options, source: v as GraphAlgorithmOptions['source'] })
              }
              data={[
                { label: t('graph.algorithm.throughStates'), value: 'states' },
                { label: t('graph.algorithm.betweenPatterns'), value: 'patterns' },
              ]}
            />
            <SegmentedControl
              size="xs"
              aria-label={t('graph.algorithm.roundTripWay')}
              value={options.open ? 'one-way' : 'round'}
              onChange={(v) => onChange({ ...options, open: v === 'one-way' })}
              data={[
                {
                  label: t('graph.algorithm.roundTripSiteswap'),
                  value: 'round',
                },
                {
                  label: t('graph.algorithm.wayFirstLast'),
                  value: 'one-way',
                },
              ]}
            />
            {options.source === 'states' ? (
              <MultiSelect
                label={
                  <>
                    <Trans
                      i18nKey="graph.algorithm.statesToPass"
                      components={{ term: <Term id="state" /> }}
                    />
                  </>
                }
                description={
                  options.open ? t('graph.algorithm.hintOpenWalk') : t('graph.algorithm.hint')
                }
                placeholder={options.states.length > 0 ? undefined : '111'}
                searchable
                limit={12}
                data={states}
                value={options.states}
                onChange={(value) => onChange({ ...options, states: value })}
              />
            ) : (
              <TagsInput
                label={t('graph.algorithm.patternsJuggle')}
                description={
                  options.open
                    ? t('graph.algorithm.onceFirstLast')
                    : t('graph.algorithm.onceWhicheverOrder')
                }
                placeholder={options.patterns.length > 0 ? undefined : '531'}
                splitChars={[',', ' ']}
                value={options.patterns}
                onChange={(value) => onChange({ ...options, patterns: value })}
              />
            )}
          </>
        ) : null}

        {options.algorithm ? (
          <Group>
            <Button size="xs" onClick={onRun} loading={running} disabled={!canRun(options)}>
              {options.algorithm === 'random-walk' && walk
                ? t('graph.algorithm.runAgain')
                : t('common.run')}
            </Button>
          </Group>
        ) : null}

        {error ? (
          <Alert color={dangerColor} title={t('graph.algorithm.runFailed')}>
            {error}
          </Alert>
        ) : null}
        {walk && !error ? <WalkResult walk={walk} /> : null}
        {walk && !error && playback && playback.length > 1 ? (
          <WalkPlayer playback={playback} />
        ) : null}
      </Stack>
    </Paper>
  )
}
