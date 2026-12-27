import { Anchor, Grid, Group, SimpleGrid, Stack, Title } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { listQueries } from '../../api/lists'
import { trickLabel } from '../../api/tricks'
import type { TrickList } from '../../api/types'
import { OnwardIcon } from '../../icons'
import { fromTrickAnimation, trickAnimatorProp } from '../../lib/animatorSettings'
import { trickHref } from '../../lib/routes'
import { PatternPreview } from '../PatternPreview'
import { ListCard } from '../ListCard'
import { useTranslation } from 'react-i18next'

/** How many lists the section shows, and how many of each list's tricks. */
const LISTS = 3
const TRICKS = 3

/**
 * The tricks a list shows off, by name, where its first ones are not its
 * best: the Library of Juggling starts alphabetically. Any other list shows
 * its first tricks.
 */
const samples: Record<string, string[]> = {
  'Library of Juggling': ['Yo-Yo', "Juggler's Tennis", '534 Mills Mess'],
}

/** A few of a list's tricks, each juggled above its link. */
function ListTricks({ list }: { list: TrickList }) {
  const { data } = useQuery(listQueries.entries(list.id))
  const tricks = (data ?? []).flatMap((entry) => (entry.trick ? [entry.trick] : []))
  const picked = samples[list.name]
  const shown = picked
    ? picked.flatMap((name) => tricks.find((trick) => trick.name === name) ?? [])
    : tricks.slice(0, TRICKS)
  return (
    <SimpleGrid cols={TRICKS} spacing="xs">
      {shown.map((trick) => (
        <Stack key={trick.id} gap={4} align="center">
          {trick.siteswap ? (
            <PatternPreview
              pattern={trick.siteswap}
              motion={fromTrickAnimation(trick.animation, trick.prop)}
              prop={trickAnimatorProp(trick.animation, trick.prop)}
              size={80}
            />
          ) : null}
          <Anchor component={Link} to={trickHref(trick.id, list.id)} size="sm" ta="center">
            {trickLabel(trick)}
          </Anchor>
        </Stack>
      ))}
    </SimpleGrid>
  )
}

/**
 * The community's most popular public lists, a few of their tricks, and the
 * way to more; `loading` until they are here.
 */
export function CommunityLists({ loading = null }: { loading?: ReactNode }) {
  const { t } = useTranslation()
  const { data, isPending } = useQuery(
    listQueries.discover({ sort: 'popular', limit: LISTS, offset: 0 }),
  )
  if (isPending) return loading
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
      {data.lists.map((list) => (
        <Grid key={list.id} align="center">
          <Grid.Col span={{ base: 12, sm: 5 }}>
            <ListCard list={list} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 7 }}>
            <ListTricks list={list} />
          </Grid.Col>
        </Grid>
      ))}
    </Stack>
  )
}
