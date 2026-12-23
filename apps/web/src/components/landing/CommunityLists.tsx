import { Anchor, Group, SimpleGrid, Stack, Title } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { listQueries } from '../../api/lists'
import { trickLabel } from '../../api/tricks'
import type { TrickList } from '../../api/types'
import { OnwardIcon } from '../../icons'
import { fromTrickAnimation, trickAnimatorProp } from '../../lib/animatorSettings'
import { trickHref } from '../../lib/routes'
import { PatternPreview } from '../PatternPreview'
import { ListCard } from '../TrickListsPanel'
import { useTranslation } from 'react-i18next'

/** How many lists the row shows, and how many of each list's tricks. */
const LISTS = 3
const TRICKS = 3

/** A few of a list's first tricks, each juggled small beside its link. */
function ListTricks({ list }: { list: TrickList }) {
  const { data } = useQuery(listQueries.entries(list.id))
  const tricks = (data ?? []).flatMap((entry) => (entry.trick ? [entry.trick] : []))
  return (
    <Stack gap={4} px="sm">
      {tricks.slice(0, TRICKS).map((trick) => (
        <Group key={trick.id} gap="xs" wrap="nowrap">
          {trick.siteswap ? (
            <PatternPreview
              pattern={trick.siteswap}
              motion={fromTrickAnimation(trick.animation, trick.prop)}
              prop={trickAnimatorProp(trick.animation, trick.prop)}
              size={32}
            />
          ) : null}
          <Anchor component={Link} to={trickHref(trick.id, list.id)} size="sm" truncate>
            {trickLabel(trick)}
          </Anchor>
        </Group>
      ))}
    </Stack>
  )
}

/** The community's most popular public lists, a few of their tricks, and the way to more. */
export function CommunityLists() {
  const { t } = useTranslation()
  const { data } = useQuery(listQueries.discover({ sort: 'popular', limit: LISTS, offset: 0 }))
  if (!data?.lists.length) return null
  return (
    <Stack gap="sm">
      <Group justify="space-between" align="baseline">
        <Title order={2} size="h3">
          {t('landing.community.title')}
        </Title>
        <Anchor component={Link} to="/apps/lists" size="sm">
          <Group gap={4} component="span">
            {t('landing.community.more')}
            <OnwardIcon size={14} />
          </Group>
        </Anchor>
      </Group>
      <SimpleGrid cols={{ base: 1, sm: LISTS }} spacing="md">
        {data.lists.map((list) => (
          <Stack key={list.id} gap="xs">
            <ListCard list={list} />
            <ListTricks list={list} />
          </Stack>
        ))}
      </SimpleGrid>
    </Stack>
  )
}
