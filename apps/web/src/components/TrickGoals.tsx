import {
  ActionIcon,
  Anchor,
  Box,
  Button,
  Checkbox,
  Group,
  Menu,
  Progress,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import {
  AchievedIcon,
  AddIcon,
  CustomGoalIcon,
  DurationIcon,
  GoalIcon,
  TrickListsIcon,
  UndoIcon,
} from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { addGoalToList, listQueries, removeGoalFromList } from '../api/lists'
import { createGoal, goalQueries, unachieveGoal } from '../api/goals'
import { trickQueries } from '../api/tricks'
import type { Goal, GoalStat, Metric, MetricStats, PatternRecord, TrickRate } from '../api/types'
import { uuidv7 } from '../lib/uuid'
import { listHref } from '../lib/routes'
import {
  goalCurrent,
  goalPresets,
  goalSummary,
  hasPreset,
  recordPresets,
  relevantRecord,
  presetReached,
  isStatGoal,
  MAX_GOAL_DESCRIPTION,
  type GoalPreset,
} from '../lib/goals'
import { isOneSided, type HandRequirement } from '../lib/handSide'
import { invalidateGoals } from '../lib/invalidate'
import { HandRequirementPicker } from './HandSide'
import { GoalAchieveButton } from './GoalAchieveButton'
import { EditGoalModal } from './EditGoalModal'
import { EntityActions } from './entity/EntityActions'
import { goalModel } from './entity/models'
import { MilestoneMark } from './MilestoneMark'
import { ListIcon } from './ListIcon'
import { MetricValueInput } from './MetricValueInput'
import { NewListModal } from './ListForm'
import { achievedColor, openGoalColor } from '../colors'
import { ErrorText } from './ErrorAlert'
import { useTranslation } from 'react-i18next'
import { entityName } from '../lib/entityName'

/**
 * Which list the goal belongs to: picking one puts the goal (and its
 * trick) on that list, picking the same one again takes it off. A goal
 * belongs to at most one list, so this is a radio, not a set of checks.
 */
function GoalListMenu({ goal }: { goal: Goal }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const listsQuery = useQuery(listQueries.list())
  const [creating, setCreating] = useState(false)
  const lists = (listsQuery.data ?? []).filter((l) => l.owned)
  const on = lists.find((l) => l.id === goal.listId)
  const move = useMutation({
    meta: { tourEvent: 'goal-listed', showsError: true },
    mutationFn: ({ listId, add }: { listId: string; add: boolean }) =>
      add ? addGoalToList(listId, goal.id) : removeGoalFromList(listId, goal.id),
    onSuccess: () => {
      invalidateGoals(queryClient)
    },
  })

  return (
    <>
      <Menu position="bottom-end" closeOnItemClick={false} onClose={() => move.reset()}>
        <Tooltip
          label={
            on
              ? t('goals.onName', 'On {{name}}', { name: on.name })
              : t('goals.putThisGoalOnAList', 'Put this goal on a list')
          }
        >
          <Menu.Target>
            <ActionIcon
              size="sm"
              variant={on ? 'light' : 'subtle'}
              aria-label={t('shared.list', 'List')}
              data-tour="goal-lists"
              data-tour-goal={goal.id}
            >
              {on ? <ListIcon name={on.icon} size={14} /> : <TrickListsIcon size={14} />}
            </ActionIcon>
          </Menu.Target>
        </Tooltip>
        <Menu.Dropdown>
          <Menu.Label>{t('goals.onAList', 'On a list')}</Menu.Label>
          {lists.map((l) => {
            const member = l.id === goal.listId
            return (
              <Menu.Item
                key={l.id}
                leftSection={<ListIcon name={l.icon} size={14} />}
                rightSection={<Checkbox.Indicator size="xs" radius="xl" checked={member} />}
                onClick={() => move.mutate({ listId: l.id, add: !member })}
              >
                {l.name}
              </Menu.Item>
            )
          })}
          <ErrorText error={move.error} px="sm" maw={220} />
          {on ? (
            <>
              <Menu.Divider />
              <Menu.Item
                component={Link}
                to={listHref(on.id)}
                leftSection={<ListIcon name={on.icon} size={14} />}
              >
                {t('goals.openName', 'Open {{name}}', { name: on.name })}
              </Menu.Item>
            </>
          ) : null}
          {lists.length > 0 ? <Menu.Divider /> : null}
          <Menu.Item
            leftSection={<AddIcon size={14} />}
            closeMenuOnClick
            onClick={() => setCreating(true)}
          >
            {t('shared.newEntityEllipsis', 'New {{entity}}…', { entity: entityName('list', 1) })}
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
      <NewListModal
        opened={creating}
        onClose={() => setCreating(false)}
        submitLabel={t('shared.createEntity', 'Create {{entity}}', {
          entity: entityName('list', 1),
        })}
        onCreated={(list) =>
          addGoalToList(list.id, goal.id).then(() => invalidateGoals(queryClient))
        }
      />
    </>
  )
}

/**
 * The list a goal sits on, as a link beside it: a goal that belongs to a
 * list is usually read as part of that list, so make it one click away.
 */
function GoalListLink({ goal }: { goal: Goal }) {
  const { t } = useTranslation()
  const listsQuery = useQuery(listQueries.list())
  const list = goal.listId ? listsQuery.data?.find((l) => l.id === goal.listId) : undefined
  if (!list) return null
  return (
    <Tooltip label={t('goals.openName', 'Open {{name}}', { name: list.name })}>
      <Anchor
        component={Link}
        to={listHref(list.id)}
        size="xs"
        c="dimmed"
        style={{ flexShrink: 0 }}
      >
        <Group gap={2} wrap="nowrap">
          <ListIcon name={list.icon} size={12} />
          {list.name}
        </Group>
      </Anchor>
    </Tooltip>
  )
}

export function GoalRow({ goal }: { goal: Goal }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const invalidate = () => invalidateGoals(queryClient)

  const undoMutation = useMutation({
    mutationFn: () => unachieveGoal(goal.id),
    onSuccess: invalidate,
  })
  const [editing, setEditing] = useState(false)

  const { achieved } = goal
  const stat = isStatGoal(goal)
  const current = goalCurrent(goal)
  const achievedMark = (
    <Tooltip
      label={
        goal.achievedAt
          ? t('goals.achievedMarkedOnVal', 'Achieved: marked on {{val}}', {
              val: new Date(goal.achievedAt).toLocaleDateString(),
            })
          : t('goals.achievedMetByYourLogs', 'Achieved: met by your logs')
      }
    >
      <Box c={achievedColor} style={{ display: 'inline-flex', flexShrink: 0 }}>
        <AchievedIcon
          size={16}
          weight="bold"
          role="img"
          aria-label={t('shared.achieved', 'Achieved')}
        />
      </Box>
    </Tooltip>
  )

  return (
    <Stack gap={4}>
      <Group justify="space-between" wrap="nowrap">
        <Group gap={6} wrap="nowrap" miw={0}>
          {goal.milestone ? <MilestoneMark /> : null}
          {stat ? null : (
            <Tooltip
              label={t('goals.aCustomGoalOnlyYouTickItOff', 'A custom goal: only you tick it off')}
            >
              <CustomGoalIcon
                size={14}
                style={{ flexShrink: 0 }}
                aria-label={t('goals.customGoal', 'Custom goal')}
              />
            </Tooltip>
          )}
          <Text size="sm" fw={goal.milestone ? 700 : undefined}>
            {goalSummary(goal)}
            {stat
              ? current != null
                ? t('shared.nowCurrent', '(now {{current}})', { current })
                : t('goals.noDataYet', ' (no data yet)')
              : null}
          </Text>
          <GoalListLink goal={goal} />
        </Group>
        <Group gap={4} wrap="nowrap">
          {/* A measured goal has its mark after its bar. */}
          {achieved ? stat ? null : achievedMark : <GoalAchieveButton goal={goal} />}
          {goal.achievedAt ? (
            <Tooltip
              label={
                stat
                  ? t(
                      'goals.takeBackTheMarkYourLogsMayStillMeetIt',
                      'Take back the mark (your logs may still meet it)',
                    )
                  : t('goals.takeBackTheMark', 'Take back the mark')
              }
            >
              <ActionIcon
                size="sm"
                aria-label={t('goals.unmarkAchieved', 'Unmark achieved')}
                onClick={() => undoMutation.mutate()}
                loading={undoMutation.isPending}
              >
                <UndoIcon size={14} />
              </ActionIcon>
            </Tooltip>
          ) : null}
          <GoalListMenu goal={goal} />
          <EntityActions
            model={goalModel}
            entity={goal}
            compact
            onEdit={() => setEditing(true)}
            deleteNote={() => goalSummary(goal)}
          />
        </Group>
      </Group>
      {stat ? (
        <Group gap={6} wrap="nowrap">
          <Progress
            flex={1}
            value={goal.progress * 100}
            size="sm"
            color={achieved ? achievedColor : openGoalColor}
          />
          {achieved ? achievedMark : null}
        </Group>
      ) : null}
      {editing ? <EditGoalModal goal={goal} opened onClose={() => setEditing(false)} /> : null}
    </Stack>
  )
}

/**
 * One-click buttons for the common goals the trick doesn't have yet and its
 * logs haven't already reached.
 */
export function GoalPresets({
  trickId,
  props,
  goals,
  stats,
  rate,
}: {
  trickId: string
  props: number | null | undefined
  goals: Goal[]
  stats: MetricStats[]
  rate?: TrickRate
}) {
  const { t } = useTranslation()
  const presets = goalPresets(props).filter(
    (p) => !hasPreset(goals, p) && !presetReached(stats, p, rate),
  )
  if (presets.length === 0) return null
  return (
    <PresetButtons trickId={trickId} label={t('goals.suggested', 'Suggested:')} presets={presets} />
  )
}

/**
 * Targets from what other jugglers have done on the pattern
 * (juggling-records.com), only those above the trick's own best, in one unit
 * (see `relevantRecord`). The record holder isn't named; the link has that.
 */
export function RecordGoals({
  trickId,
  goals,
  stats,
  rate,
}: {
  trickId: string
  goals: Goal[]
  stats: MetricStats[]
  rate?: TrickRate
}) {
  const { t } = useTranslation()
  const recordsQuery = useQuery(trickQueries.records(trickId))
  const record = relevantRecord(recordsQuery.data ?? [], stats)
  if (!record) return null
  const presets = recordPresets(record).filter(
    (p) => !hasPreset(goals, p) && !presetReached(stats, p, rate),
  )
  if (presets.length === 0) return null
  return (
    <Stack gap={2}>
      <PresetButtons
        trickId={trickId}
        label={t('goals.fromJugglers', 'From {{jugglers}} jugglers:', {
          jugglers: record.jugglers,
        })}
        presets={presets}
      />
      <RecordSource record={record} />
    </Stack>
  )
}

function RecordSource({ record }: { record: PatternRecord }) {
  const { t } = useTranslation()
  const from = countryName(record.holderCountry)
  const year = record.performedOn?.slice(0, 4)
  return (
    <Text size="xs" c="dimmed">
      {from
        ? year
          ? t('goals.recordByFromYear', 'Record by a juggler from {{from}}, {{year}}.', {
              from,
              year,
            })
          : t('goals.recordByFrom', 'Record by a juggler from {{from}}.', { from })
        : year
          ? t('goals.recordByYear', 'Record by a juggler, {{year}}.', { year })
          : t('goals.recordBy', 'Record by a juggler.')}{' '}
      <Anchor href={record.url} target="_blank" rel="noopener noreferrer" size="xs">
        {t('shared.jugglingRecords', 'Juggling Records')}
      </Anchor>
    </Text>
  )
}

/** The country a two-letter code stands for, else the code itself. */
function countryName(code: string | undefined): string | undefined {
  if (!code) return undefined
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code.toUpperCase())
  } catch {
    return code.toUpperCase()
  }
}

/** One-click buttons that each create the goal they name. */
function PresetButtons({
  trickId,
  label,
  presets,
}: {
  trickId: string
  label: string
  presets: GoalPreset[]
}) {
  const queryClient = useQueryClient()
  const mutation = useMutation({
    meta: { tourEvent: 'goal-created' },
    mutationFn: (preset: GoalPreset) =>
      createGoal({
        id: uuidv7(),
        trickId,
        metric: preset.metric,
        stat: preset.stat,
        target: preset.target,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: goalQueries.all() }),
  })
  return (
    <Group gap={4}>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      {presets.map((p) => (
        <Button
          key={p.id}
          size="compact-xs"
          variant="light"
          leftSection={
            p.metric === 'duration' ? <DurationIcon size={12} /> : <GoalIcon size={12} />
          }
          onClick={() => mutation.mutate(p)}
          loading={mutation.isPending && mutation.variables?.id === p.id}
        >
          {p.label}
        </Button>
      ))}
    </Group>
  )
}

type GoalKind = 'stat' | 'custom'

export function CreateGoalForm({
  trickId,
  siteswap,
}: {
  trickId: string
  siteswap: string | null
}) {
  const { t } = useTranslation()
  const oneSided = isOneSided(siteswap)
  const queryClient = useQueryClient()
  const [kind, setKind] = useState<GoalKind>('stat')
  const [metric, setMetric] = useState<Metric>('catches')
  const [stat, setStat] = useState<GoalStat>('best')
  const [target, setTarget] = useState<number | ''>('')
  const [description, setDescription] = useState('')
  const [side, setSide] = useState<HandRequirement | ''>('')

  const mutation = useMutation({
    meta: { tourEvent: 'goal-created' },
    mutationFn: () => {
      const common = { id: uuidv7(), trickId, side: oneSided && side ? side : undefined }
      return kind === 'custom'
        ? createGoal({ ...common, description: description.trim() })
        : createGoal({ ...common, metric, stat, target: Number(target) })
    },
    onSuccess: () => {
      setTarget('')
      setDescription('')
      queryClient.invalidateQueries({ queryKey: goalQueries.all() })
    },
  })
  const ready = kind === 'custom' ? description.trim() !== '' : target !== ''

  return (
    <Group gap={4} wrap="wrap">
      <SegmentedControl
        size="xs"
        value={kind}
        onChange={(v) => setKind(v as GoalKind)}
        data={[
          { value: 'stat', label: t('shared.target2', 'Target') },
          { value: 'custom', label: t('goals.custom', 'Custom') },
        ]}
        aria-label={t('goals.kindOfGoal', 'Kind of goal')}
      />
      {kind === 'custom' ? (
        <TextInput
          size="xs"
          placeholder={t('goals.egJuggleItOnTheSummit', 'e.g. Juggle it on the summit')}
          aria-label={t('shared.goal', 'Goal')}
          value={description}
          maxLength={MAX_GOAL_DESCRIPTION}
          onChange={(e) => setDescription(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && ready) mutation.mutate()
          }}
          style={{ flex: 1, minWidth: 180 }}
        />
      ) : (
        <>
          <Select
            aria-label={t('shared.statistic', 'Statistic')}
            size="xs"
            value={stat}
            onChange={(v) => setStat((v ?? 'best') as GoalStat)}
            data={[
              { value: 'best', label: t('shared.best', 'Best') },
              { value: 'mean', label: t('shared.mean', 'Mean') },
              { value: 'total', label: t('shared.total', 'Total') },
            ]}
            w={110}
          />
          <MetricValueInput
            metric={metric}
            onMetricChange={(m) => {
              // A catch count makes no sense as a duration and vice versa.
              if (m !== metric) setTarget('')
              setMetric(m)
            }}
            value={target}
            onValueChange={setTarget}
            siteswap={siteswap}
          />
        </>
      )}
      {oneSided ? <HandRequirementPicker value={side} onChange={setSide} /> : null}
      <Button
        size="xs"
        variant="light"
        leftSection={<GoalIcon size={14} />}
        onClick={() => mutation.mutate()}
        loading={mutation.isPending}
        disabled={!ready}
      >
        {t('shared.addEntity', 'Add {{entity}}', { entity: entityName('goal', 1) })}
      </Button>
    </Group>
  )
}
