import {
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
import { ErrorAlert } from './ErrorAlert'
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
import { useTranslation, Trans } from 'react-i18next'
import { entityName } from '../lib/entityName'

/** Runs fn over items a few at a time, so a big batch doesn't open hundreds of requests at once. */
async function inChunks<T>(items: T[], fn: (item: T) => Promise<unknown>, size = 8) {
  for (let i = 0; i < items.length; i += size) {
    await Promise.all(items.slice(i, i + size).map(fn))
  }
}

/** Puts one tag (picked, or created on the spot) on every trick. */
function BatchTagButton({ trickIds }: { trickIds: string[] }) {
  const { t } = useTranslation()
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
          {t('tricks.batchActions.tag')}
        </Button>
      </Popover.Target>
      <Popover.Dropdown p="xs">
        <Stack gap={4}>
          <Text size="xs" c="dimmed">
            {t('tricks.batchActions.tagCountTricks', { count: trickIds.length })}
          </Text>
          <CreatableSelect
            placeholder={t('tricks.tagName')}
            aria-label={t('tricks.tagName')}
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
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const listsQuery = useQuery({ ...listQueries.list(), enabled: opened })
  const ownLists = (listsQuery.data ?? []).filter((l) => l.owned)
  const [metric, setMetric] = useState<Metric>('catches')
  const [stat, setStat] = useState<GoalStat>('best')
  const [target, setTarget] = useState<number | ''>(100)
  const [listChoice, setListChoice] = useState<ListChoice>(listId ? 'existing' : 'none')
  const [pickedList, setPickedList] = useState<string | null>(listId ?? null)
  const [listName, setListName] = useState('')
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
        listId: list?.id,
        items: trickIds.map((trickId) => ({ id: uuidv7(), trickId, target: Number(target) })),
      })
      return { goals: goals.length, listId: list?.id, listName: list?.name }
    },
    onSuccess: (result) => {
      setDone(result)
      invalidateGoals(queryClient)
    },
    meta: { showsError: true },
  })

  const close = () => {
    setDone(null)
    save.reset()
    onClose()
  }
  const listMissing =
    (listChoice === 'new' && !listName.trim()) || (listChoice === 'existing' && !pickedList)

  return (
    <Modal
      opened={opened}
      onClose={close}
      title={t('tricks.batchActions.setGoalCount', { count: trickIds.length })}
    >
      {done ? (
        <Stack gap="sm">
          <Text size="sm">
            <Trans
              i18nKey={
                done.listId ? 'tricks.batchActions.nowGoalOnList' : 'tricks.batchActions.nowGoal'
              }
              values={{
                goal: goalSummary({ metric, stat, target: Number(target) }),
                list: done.listName,
              }}
              components={{
                list: done.listId ? (
                  // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a router link (to, not href): Enter fires its click
                  <Anchor component={Link} to={listHref(done.listId)} onClick={close}>
                    {done.listName}
                  </Anchor>
                ) : (
                  <span />
                ),
              }}
            />
          </Text>
          <Group justify="flex-end">
            <Button onClick={close}>{t('common.close')}</Button>
          </Group>
        </Stack>
      ) : (
        <Stack gap="sm">
          <Group gap="xs" align="flex-end">
            <Select
              size="xs"
              label={t('common.stat')}
              value={stat}
              onChange={(v) => setStat((v ?? 'best') as GoalStat)}
              data={[
                { value: 'best', label: t('common.best') },
                { value: 'mean', label: t('common.mean') },
                { value: 'total', label: t('common.total') },
              ]}
              allowDeselect={false}
              w={100}
            />
            <Stack gap={2}>
              <Text size="xs" fw={500}>
                {t('tricks.batchActions.least')}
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
              {t('tricks.batchActions.gatherList')}
            </Text>
            <SegmentedControl
              size="xs"
              value={listChoice}
              onChange={(v) => setListChoice(v as ListChoice)}
              data={[
                { value: 'none', label: t('tricks.batchActions.none') },
                {
                  value: 'new',
                  label: t('common.newEntity', { entity: entityName('list', 1) }),
                },
                {
                  value: 'existing',
                  label: t('tricks.existing'),
                  disabled: ownLists.length === 0,
                },
              ]}
            />
            {listChoice === 'new' ? (
              <TextInput
                aria-label={t('tricks.batchActions.listName')}
                size="xs"
                placeholder={t('tricks.batchActions.listName')}
                value={listName}
                onChange={(e) => setListName(e.currentTarget.value)}
              />
            ) : null}
            {listChoice === 'existing' ? (
              <Select
                aria-label={t('common.list')}
                size="xs"
                placeholder={t('tricks.batchActions.pickList')}
                data={ownLists.map((l) => ({ value: l.id, label: l.name }))}
                value={pickedList}
                onChange={setPickedList}
                searchable
              />
            ) : null}
          </Stack>
          <Text size="xs" c="dimmed">
            {t('tricks.batchActions.alreadyGoal')}
          </Text>
          <ErrorAlert error={save.error} title={t('tricks.batchActions.setGoalsFailed')} />
          <Group justify="flex-end">
            <Button variant="default" onClick={close}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={() => save.mutate()}
              loading={save.isPending}
              disabled={target === '' || listMissing}
            >
              {t('tricks.batchActions.setCountGoals', { count: trickIds.length })}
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
  const { t } = useTranslation()
  const [settingGoal, setSettingGoal] = useState(false)
  return (
    <Group gap="xs" wrap="nowrap">
      <BatchTagButton trickIds={trickIds} />
      <Button
        size="xs"
        variant="light"
        leftSection={<GoalIcon size={14} />}
        onClick={() => setSettingGoal(true)}
      >
        {t('common.goal')}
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
