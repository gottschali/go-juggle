import {
  Alert,
  Anchor,
  Button,
  Group,
  Modal,
  Popover,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useDisclosure } from '@mantine/hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../api/auth'
import { setGoalBatch } from '../api/goals'
import { assignTag, createTag, tagQueries } from '../api/tags'
import { createList, listQueries } from '../api/lists'
import type { GoalStat, Metric, Tag } from '../api/types'
import { GoalIcon, TagIcon } from '../icons'
import { goalSummary } from '../lib/goals'
import { invalidateGoals } from '../lib/invalidate'
import { listHref } from '../lib/routes'
import { uuidv7 } from '../lib/uuid'
import { CreatableSelect } from './CreatableSelect'
import { MetricValueInput } from './MetricValueInput'
import { dangerColor } from '../colors'

/** Runs fn over items a few at a time, so a big batch doesn't open hundreds of requests at once. */
async function inChunks<T>(items: T[], fn: (item: T) => Promise<unknown>, size = 8) {
  for (let i = 0; i < items.length; i += size) {
    await Promise.all(items.slice(i, i + size).map(fn))
  }
}

/** Puts one tag (picked, or created on the spot) on every trick. */
function BatchTagButton({ trickIds }: { trickIds: string[] }) {
  const queryClient = useQueryClient()
  const [opened, { set: setOpened, close, toggle }] = useDisclosure(false)
  const tagsQuery = useQuery({ ...tagQueries.list(), enabled: opened })
  const tag = useMutation({
    mutationFn: async (pick: { tagId: string } | { name: string }) => {
      const tagId = 'tagId' in pick ? pick.tagId : (await createTag(uuidv7(), pick.name)).id
      await inChunks(trickIds, (trickId) => assignTag(trickId, tagId))
    },
    onSuccess: () => {
      close()
      queryClient.invalidateQueries({ queryKey: tagQueries.all() })
    },
  })
  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-start" trapFocus>
      <Popover.Target>
        <Button
          size="xs"
          variant="light"
          leftSection={<TagIcon size={14} />}
          onClick={toggle}
          loading={tag.isPending}
        >
          Tag
        </Button>
      </Popover.Target>
      <Popover.Dropdown p="xs">
        <Stack gap={4}>
          <Text size="xs" c="dimmed">
            Tag {trickIds.length} {trickIds.length === 1 ? 'trick' : 'tricks'} with
          </Text>
          <CreatableSelect
            placeholder="Tag name"
            aria-label="Tag name"
            size="xs"
            data={(tagsQuery.data ?? []).map((t: Tag) => ({ value: t.id, label: t.name }))}
            value={null}
            onSelect={(tagId) => tag.mutate({ tagId })}
            onCreate={(name) => tag.mutate({ name })}
            creating={tag.isPending}
          />
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}

type ListChoice = 'none' | 'existing' | 'new'

/**
 * Sets the same goal (e.g. best ≥ 100 catches) on every trick, and can
 * gather the goals onto a list, new or existing, adding the tricks to it.
 * A trick that already has that goal keeps it.
 */
function BatchGoalModal({
  trickIds,
  listId,
  opened,
  onClose,
}: {
  trickIds: string[]
  /** The list the tricks came from, offered as the goals' home. */
  listId?: string
  opened: boolean
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const listsQuery = useQuery({ ...listQueries.list(), enabled: opened })
  const ownLists = (listsQuery.data ?? []).filter((l) => l.owned)
  const [metric, setMetric] = useState<Metric>('catches')
  const [stat, setStat] = useState<GoalStat>('best')
  const [target, setTarget] = useState<number | ''>(100)
  const [listChoice, setListChoice] = useState<ListChoice>(listId ? 'existing' : 'none')
  const [pickedList, setPickedList] = useState<string | null>(listId ?? null)
  const [listName, setListName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ goals: number; listId?: string; listName?: string } | null>(
    null,
  )

  const save = useMutation({
    mutationFn: async () => {
      let list: { id: string; name: string } | undefined
      if (listChoice === 'new') {
        list = await createList(uuidv7(), { name: listName.trim(), visibility: 'private' })
      } else if (listChoice === 'existing' && pickedList) {
        list = ownLists.find((l) => l.id === pickedList)
      }
      const goals = await setGoalBatch({
        metric,
        stat,
        comparator: 'gte',
        listId: list?.id,
        items: trickIds.map((trickId) => ({ id: uuidv7(), trickId, target: Number(target) })),
      })
      return { goals: goals.length, listId: list?.id, listName: list?.name }
    },
    onSuccess: (result) => {
      setError(null)
      setDone(result)
      invalidateGoals(queryClient)
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  const close = () => {
    setDone(null)
    setError(null)
    onClose()
  }
  const listMissing =
    (listChoice === 'new' && !listName.trim()) || (listChoice === 'existing' && !pickedList)

  return (
    <Modal
      opened={opened}
      onClose={close}
      title={`Set a goal for ${trickIds.length} ${trickIds.length === 1 ? 'trick' : 'tricks'}`}
    >
      {done ? (
        <Stack gap="sm">
          <Text size="sm">
            Every trick now has the goal{' '}
            {goalSummary({ metric, stat, comparator: 'gte', target: Number(target) })}
            {done.listId ? (
              <>
                , gathered on{' '}
                {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a router link (to, not href): Enter fires its click */}
                <Anchor component={Link} to={listHref(done.listId)} onClick={close}>
                  {done.listName}
                </Anchor>
              </>
            ) : null}
            .
          </Text>
          <Group justify="flex-end">
            <Button onClick={close}>Close</Button>
          </Group>
        </Stack>
      ) : (
        <Stack gap="sm">
          <Group gap="xs" align="flex-end">
            <Select
              size="xs"
              label="Stat"
              value={stat}
              onChange={(v) => setStat((v ?? 'best') as GoalStat)}
              data={[
                { value: 'best', label: 'Best' },
                { value: 'mean', label: 'Mean' },
                { value: 'total', label: 'Total' },
              ]}
              allowDeselect={false}
              w={100}
            />
            <Stack gap={2}>
              <Text size="xs" fw={500}>
                At least
              </Text>
              <MetricValueInput
                metric={metric}
                onMetricChange={(m) => {
                  if (m !== metric) setTarget('')
                  setMetric(m)
                }}
                value={target}
                onValueChange={setTarget}
              />
            </Stack>
          </Group>
          <Stack gap={4}>
            <Text size="xs" fw={500}>
              Gather on a list
            </Text>
            <SegmentedControl
              size="xs"
              value={listChoice}
              onChange={(v) => setListChoice(v as ListChoice)}
              data={[
                { value: 'none', label: 'None' },
                { value: 'new', label: 'New list' },
                { value: 'existing', label: 'Existing', disabled: ownLists.length === 0 },
              ]}
            />
            {listChoice === 'new' ? (
              <TextInput
                aria-label="List name"
                size="xs"
                placeholder="List name"
                value={listName}
                onChange={(e) => setListName(e.currentTarget.value)}
              />
            ) : null}
            {listChoice === 'existing' ? (
              <Select
                aria-label="List"
                size="xs"
                placeholder="Pick a list"
                data={ownLists.map((l) => ({ value: l.id, label: l.name }))}
                value={pickedList}
                onChange={setPickedList}
                searchable
              />
            ) : null}
          </Stack>
          <Text size="xs" c="dimmed">
            A trick that already has this goal keeps it instead of getting a second one.
          </Text>
          {error ? (
            <Alert color={dangerColor} title="Could not set the goals">
              {error}
            </Alert>
          ) : null}
          <Group justify="flex-end">
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button
              onClick={() => save.mutate()}
              loading={save.isPending}
              disabled={target === '' || listMissing}
            >
              Set {trickIds.length} {trickIds.length === 1 ? 'goal' : 'goals'}
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  )
}

/**
 * What can be done to many tricks at once: tag them all, or give them all
 * the same goal (optionally gathered on a list).
 */
export function TrickBatchActions({ trickIds, listId }: { trickIds: string[]; listId?: string }) {
  const [settingGoal, setSettingGoal] = useState(false)
  return (
    <Group gap="xs">
      <BatchTagButton trickIds={trickIds} />
      <Button
        size="xs"
        variant="light"
        leftSection={<GoalIcon size={14} />}
        onClick={() => setSettingGoal(true)}
      >
        Set goal
      </Button>
      <BatchGoalModal
        trickIds={trickIds}
        listId={listId}
        opened={settingGoal}
        onClose={() => setSettingGoal(false)}
      />
    </Group>
  )
}
