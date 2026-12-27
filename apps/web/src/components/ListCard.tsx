import { Button, Card, Group, Stack, Text, Tooltip } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { followList, listQueries, unfollowList } from '../api/lists'
import type { TrickList } from '../api/types'
import { achievedColor, sharedColor } from '../colors'
import { CompletedIcon, CopyIcon, PublicIcon, SaveToListIcon } from '../icons'
import { listReach, listStats } from '../lib/listStats'
import { listHref } from '../lib/routes'
import { CompletionProgress } from './CompletionProgress'
import { ListIcon } from './ListIcon'
import { PrivateMark } from './PrivateMark'
import { StatusMark } from './StatusMark'

/** Who can see a list; nothing for a built-in one, which is public by nature. */
export function VisibilityMark({ list }: { list: TrickList }) {
  const { t } = useTranslation()
  if (list.builtIn) return null
  if (list.visibility === 'private') return <PrivateMark />
  return (
    <StatusMark
      icon={PublicIcon}
      color={sharedColor}
      tooltip={
        list.visibility === 'public' ? t('lists.publicListedEveryone') : t('lists.sharedLinkAnyone')
      }
    >
      {list.visibility === 'public' ? t('common.public') : t('lists.byLink')}
    </StatusMark>
  )
}

/** The mark of a list whose goals are all achieved. */
export function ListDoneMark() {
  const { t } = useTranslation()
  return (
    <StatusMark icon={CompletedIcon} color={achievedColor}>
      {t('common.done')}
    </StatusMark>
  )
}

/**
 * How many saved or copied a list, as an icon with a number: the card's
 * line has no room for the sentence the list's own page uses.
 */
function ListReach({ list }: { list: TrickList }) {
  const { t } = useTranslation()
  const n = listReach(list)
  if (n === 0) return null
  const label = t('lists.reachCount', { count: n })
  return (
    <Tooltip label={label}>
      <Group gap={2} wrap="nowrap" aria-label={label}>
        <CopyIcon size={12} />
        <Text size="xs" c="dimmed" component="span">
          {n}
        </Text>
      </Group>
    </Tooltip>
  )
}

/**
 * Save / Saved toggle for someone else's public list: it then sits under
 * Saved in the user's lists, as its owner keeps changing it.
 */
export function FollowButton({
  list,
  size = 'xs',
}: {
  list: TrickList
  size?: 'xs' | 'compact-xs'
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const toggle = useMutation({
    // Signed out, a guest first, so saving a list needs no sign up.
    meta: { startsGuest: true },
    mutationFn: async () => {
      if (list.following) await unfollowList(list.id)
      else await followList(list.id)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: listQueries.all() })
    },
  })
  return (
    <Button
      size={size}
      variant={list.following ? 'light' : 'filled'}
      leftSection={<SaveToListIcon size={12} weight={list.following ? 'fill' : 'regular'} />}
      loading={toggle.isPending}
      onClick={(e: MouseEvent) => {
        // Cards are links: saving from one must not open it.
        e.preventDefault()
        e.stopPropagation()
        toggle.mutate()
      }}
    >
      {list.following ? t('common.saved') : t('common.save')}
    </Button>
  )
}

/** A list as a card that opens it: in the lists app, on a profile, on the landing page. */
export function ListCard({ list }: { list: TrickList }) {
  // Built-in lists too: saving one keeps it under Saved in the user's lists.
  const canFollow = !list.owned
  return (
    <Card padding="sm" component={Link} to={listHref(list.id)} style={{ textDecoration: 'none' }}>
      <Stack gap={4}>
        <Group gap="xs" wrap="nowrap" justify="space-between">
          <Group gap="xs" wrap="nowrap" miw={0}>
            <ListIcon name={list.icon} />
            <Text fw={500} truncate>
              {list.name}
            </Text>
          </Group>
          {list.completed ? <ListDoneMark /> : <VisibilityMark list={list} />}
        </Group>
        {list.description ? (
          <Text size="xs" c="dimmed" lineClamp={2}>
            {list.description}
          </Text>
        ) : null}
        <Group gap="xs" justify="space-between" wrap="nowrap">
          <Group gap="xs" wrap="nowrap" c="dimmed">
            <Text size="xs" c="dimmed">
              {listStats(list, true, false)}
            </Text>
            <ListReach list={list} />
          </Group>
          {canFollow ? <FollowButton list={list} size="compact-xs" /> : null}
        </Group>
        {list.goals.length > 0 ? (
          <CompletionProgress
            total={list.totalCompletion}
            relative={list.relativeCompletion}
            size="sm"
            withLabel={false}
          />
        ) : null}
      </Stack>
    </Card>
  )
}
