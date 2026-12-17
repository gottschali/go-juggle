import { capitalizeFirst } from '../lib/translationText'
import {
  Alert,
  Button,
  Code,
  Group,
  MultiSelect,
  Paper,
  SegmentedControl,
  Select,
  Stack,
  TagsInput,
  Text,
} from '@mantine/core'
import type { GraphWalk } from '../api/siteswap'
import { dangerColor } from '../colors'
import {
  canRun,
  GRAPH_ALGORITHMS,
  isGraphAlgorithmId,
  type GraphAlgorithmOptions,
} from '../lib/graphAlgorithms'
import { SiteswapLink } from './SiteswapLink'
import { Term } from './Term'
import { useTranslation } from 'react-i18next'

const HINT = 'Click a state in the graph, or choose here.'

function WalkSummary({ walk }: { walk: GraphWalk }) {
  const { t } = useTranslation()
  const throws = walk.throws.length
  const between = (walk.parts ?? [])
    .filter((p) => p.kind === 'transition')
    .reduce((sum, p) => sum + (p.end - p.start), 0)
  const shape = walk.closed
    ? t('shared.aSiteswapOfCountThrows', {
        defaultValue_one: 'A siteswap of {{count}} throw',
        defaultValue_other: 'A siteswap of {{count}} throws',
        count: throws,
      })
    : t('shared.aWalkOfCountThrowsFromValToWalk', {
        defaultValue_one: 'A walk of {{count}} throw, from {{val}} to {{walk}}',
        defaultValue_other: 'A walk of {{count}} throws, from {{val}} to {{walk}}',
        count: throws,
        val: walk.walk[0],
        walk: walk.walk[walk.walk.length - 1],
      })
  return (
    <Text size="sm">
      {shape}
      {walk.repeated > 0
        ? t('shared.repeatingCountTransitions', {
            defaultValue_one: ', repeating {{count}} transition.',
            defaultValue_other: ', repeating {{count}} transitions.',
            count: walk.repeated,
          })
        : '.'}
      {walk.parts
        ? t(
            'stateGraph.betweenOfThemBetweenThePatterns',
            '{{between}} of them between the patterns.',
            {
              between,
            },
          )
        : null}
    </Text>
  )
}

function WalkResult({ walk }: { walk: GraphWalk }) {
  const { t } = useTranslation()
  if (walk.throws.length === 0) {
    return (
      <Text size="sm" c="dimmed">
        {t(
          'stateGraph.youAreAlreadyThereNoThrowsNeeded',
          'You are already there: no throws needed.',
        )}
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
          ? t(
              'stateGraph.theTransitionsItTakesMoreThanOnceStand',
              'The transitions it takes more than once stand out in the graph.',
            )
          : t('stateGraph.theWalkStandsOutInTheGraph', 'The walk stands out in the graph.')}
      </Text>
    </Stack>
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
}: GraphAlgorithmPanelProps) {
  const { t } = useTranslation()
  const chosen = GRAPH_ALGORITHMS.find((a) => a.value === options.algorithm)
  return (
    <Paper p="sm">
      <Stack gap="sm">
        <Text fw={500}>{t('stateGraph.algorithms', 'Algorithms')}</Text>
        <Select
          label={t('stateGraph.runOnThisGraph', 'Run on this graph')}
          description={chosen?.description}
          placeholder={t('stateGraph.chooseAnAlgorithm', 'Choose an algorithm')}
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
              aria-label={t('stateGraph.kindOfWalk', 'Kind of walk')}
              value={options.open ? 'open' : 'closed'}
              onChange={(v) => onChange({ ...options, open: v === 'open' })}
              data={[
                { label: t('stateGraph.closedASiteswap', 'Closed: a siteswap'), value: 'closed' },
                {
                  label: t('stateGraph.openStartAndEndAnywhere', 'Open: start and end anywhere'),
                  value: 'open',
                },
              ]}
            />
            {options.open ? null : (
              <Select
                label={
                  <>
                    {t('shared.start', 'Start')}{' '}
                    <Term id="state">{t('stateGraph.state', 'state')}</Term>
                  </>
                }
                description={HINT}
                placeholder={capitalizeFirst(t('stateGraph.groundState', 'Ground state'))}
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

        {options.algorithm === 'transition' ? (
          <>
            <SegmentedControl
              size="xs"
              aria-label={t('stateGraph.whatToJoin', 'What to join')}
              value={options.source}
              onChange={(v) =>
                onChange({ ...options, source: v as GraphAlgorithmOptions['source'] })
              }
              data={[
                { label: t('stateGraph.throughStates', 'Through states'), value: 'states' },
                { label: t('stateGraph.betweenPatterns', 'Between patterns'), value: 'patterns' },
              ]}
            />
            <SegmentedControl
              size="xs"
              aria-label={t('stateGraph.roundTripOrOneWay', 'Round trip or one way')}
              value={options.open ? 'one-way' : 'round'}
              onChange={(v) => onChange({ ...options, open: v === 'one-way' })}
              data={[
                {
                  label: t('stateGraph.roundTripASiteswap', 'Round trip: a siteswap'),
                  value: 'round',
                },
                {
                  label: t('stateGraph.oneWayFirstToLast', 'One way: first to last'),
                  value: 'one-way',
                },
              ]}
            />
            {options.source === 'states' ? (
              <MultiSelect
                label={
                  <>
                    <Term id="state">{t('shared.states', 'States')}</Term>{' '}
                    {t('stateGraph.toPassThrough', 'to pass through')}
                  </>
                }
                description={
                  options.open
                    ? t(
                        'stateGraph.hintItStartsAtTheFirstAndEndsAtTheLast',
                        '{{HINT}} It starts at the first and ends at the last.',
                        { HINT },
                      )
                    : HINT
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
                label={t('stateGraph.patternsToJuggle', 'Patterns to juggle')}
                description={
                  options.open
                    ? t(
                        'stateGraph.eachOnceFromTheFirstToTheLastInWhichever',
                        'Each once, from the first to the last, in whichever order and rotation take the fewest throws between. Press Enter after each.',
                      )
                    : t(
                        'stateGraph.eachOnceInWhicheverOrderAndRotationTake',
                        'Each once, in whichever order and rotation take the fewest throws. Press Enter after each.',
                      )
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
              {t('shared.run', 'Run')}
            </Button>
          </Group>
        ) : null}

        {error ? (
          <Alert color={dangerColor} title={t('stateGraph.couldNotRunThis', 'Could not run this')}>
            {error}
          </Alert>
        ) : null}
        {walk && !error ? <WalkResult walk={walk} /> : null}
      </Stack>
    </Paper>
  )
}
