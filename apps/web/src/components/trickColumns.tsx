import { Anchor, Badge, Group, Text } from '@mantine/core'
import i18next from 'i18next'
import type { DataTableColumn } from 'mantine-datatable'
import { Link } from 'react-router-dom'
import { trickLabel } from '../api/tricks'
import type { Trick } from '../api/types'
import { achievedColor, themeVar } from '../colors'
import { AchievedIcon } from '../icons'
import { noun } from '../lib/noun'
import { TrickPreview } from './TrickPreview'
import { trickHref } from '../lib/routes'

/**
 * The columns every table of tricks starts with, sortable by their
 * accessors (name, siteswap, props, difficulty): the trick library's and
 * the community's. Without `linked` the name is plain text, for a table
 * whose rows pick a trick; the ones in `picked` are checked off and dimmed.
 */
export function trickColumns<R extends { trick: Trick }>(
  linked: boolean,
  picked?: ReadonlySet<string>,
): DataTableColumn<R>[] {
  return [
    {
      accessor: 'name',
      title: i18next.t('common.name'),
      sortable: true,
      render: ({ trick }) =>
        linked ? (
          <TrickPreview trickId={trick.id} trick={trick}>
            <Anchor component={Link} to={trickHref(trick.id)} size="sm" fw={500}>
              {trickLabel(trick)}
            </Anchor>
          </TrickPreview>
        ) : picked?.has(trick.id) ? (
          <Group gap={6} wrap="nowrap">
            <AchievedIcon
              size={16}
              color={themeVar(achievedColor)}
              aria-label={i18next.t('common.added')}
              role="img"
            />
            <Text size="sm" fw={500} c="dimmed">
              {trickLabel(trick)}
            </Text>
          </Group>
        ) : (
          <Text size="sm" fw={500}>
            {trickLabel(trick)}
          </Text>
        ),
    },
    {
      accessor: 'siteswap',
      title: i18next.t('common.notation'),
      sortable: true,
      render: ({ trick }) =>
        trick.siteswap ? (
          <Badge variant="outline" size="sm" tt="none">
            {trick.siteswap}
          </Badge>
        ) : null,
    },
    {
      accessor: 'props',
      title: noun('prop', 2, 'title'),
      sortable: true,
      textAlign: 'right',
      render: ({ trick }) => trick.props ?? '',
    },
    {
      accessor: 'difficulty',
      title: i18next.t('common.difficulty'),
      sortable: true,
      textAlign: 'right',
      render: ({ trick }) => trick.difficulty ?? '',
    },
  ]
}
