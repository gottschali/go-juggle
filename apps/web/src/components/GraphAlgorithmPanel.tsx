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

const HINT = 'Click a state in the graph, or choose here.'

function WalkSummary({ walk }: { walk: GraphWalk }) {
  const throws = walk.throws.length
  const between = (walk.parts ?? [])
    .filter((p) => p.kind === 'transition')
    .reduce((sum, p) => sum + (p.end - p.start), 0)
  const shape = walk.closed
    ? `A siteswap of ${throws} throw${throws === 1 ? '' : 's'}`
    : `A walk of ${throws} throw${throws === 1 ? '' : 's'}, from ${walk.walk[0]} to ${walk.walk[walk.walk.length - 1]}`
  return (
    <Text size="sm">
      {shape}
      {walk.repeated > 0
        ? `, repeating ${walk.repeated} transition${walk.repeated === 1 ? '' : 's'}.`
        : '.'}
      {walk.parts ? ` ${between} of them between the patterns.` : null}
    </Text>
  )
}

function WalkResult({ walk }: { walk: GraphWalk }) {
  if (walk.throws.length === 0) {
    return (
      <Text size="sm" c="dimmed">
        You are already there: no throws needed.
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
          ? 'The transitions it takes more than once stand out in the graph.'
          : 'The walk stands out in the graph.'}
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
  const chosen = GRAPH_ALGORITHMS.find((a) => a.value === options.algorithm)
  return (
    <Paper p="sm">
      <Stack gap="sm">
        <Text fw={500}>Algorithms</Text>
        <Select
          label="Run on this graph"
          description={chosen?.description}
          placeholder="Choose an algorithm"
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
              aria-label="Kind of walk"
              value={options.open ? 'open' : 'closed'}
              onChange={(v) => onChange({ ...options, open: v === 'open' })}
              data={[
                { label: 'Closed: a siteswap', value: 'closed' },
                { label: 'Open: start and end anywhere', value: 'open' },
              ]}
            />
            {options.open ? null : (
              <Select
                label={
                  <>
                    Start <Term id="state">state</Term>
                  </>
                }
                description={HINT}
                placeholder="Ground state"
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
              aria-label="What to join"
              value={options.source}
              onChange={(v) =>
                onChange({ ...options, source: v as GraphAlgorithmOptions['source'] })
              }
              data={[
                { label: 'Through states', value: 'states' },
                { label: 'Between patterns', value: 'patterns' },
              ]}
            />
            <SegmentedControl
              size="xs"
              aria-label="Round trip or one way"
              value={options.open ? 'one-way' : 'round'}
              onChange={(v) => onChange({ ...options, open: v === 'one-way' })}
              data={[
                { label: 'Round trip: a siteswap', value: 'round' },
                { label: 'One way: first to last', value: 'one-way' },
              ]}
            />
            {options.source === 'states' ? (
              <MultiSelect
                label={
                  <>
                    <Term id="state">States</Term> to pass through
                  </>
                }
                description={
                  options.open ? `${HINT} It starts at the first and ends at the last.` : HINT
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
                label="Patterns to juggle"
                description={
                  options.open
                    ? 'Each once, from the first to the last, in whichever order and rotation take the fewest throws between. Press Enter after each.'
                    : 'Each once, in whichever order and rotation take the fewest throws. Press Enter after each.'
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
              Run
            </Button>
          </Group>
        ) : null}

        {error ? (
          <Alert color={dangerColor} title="Could not run this">
            {error}
          </Alert>
        ) : null}
        {walk && !error ? <WalkResult walk={walk} /> : null}
      </Stack>
    </Paper>
  )
}
