import { Anchor, Loader, Stack, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { trickLabel, trickQueries } from '../../api/tricks'
import { listQueries } from '../../api/lists'
import { ResponsiveDataTable } from '../../components/ResponsiveDataTable'
import { TrickCard } from '../../components/TrickTable'
import { PatternPreview } from '../../components/PatternPreview'
import { applyDirection, compareBy } from '../../lib/tableSort'
import type { TrickRow } from '../../lib/trickFilter'
import type { DataTableSortStatus } from 'mantine-datatable'
import { ListGroup } from '../../components/TrickListsPanel'
import { trickHref } from '../../lib/routes'
import type { ListOrder } from '../../lib/listSort'
import { useUrlState } from '../../lib/urlState'
import { Trans, useTranslation } from 'react-i18next'
import { entityName } from '../../lib/entityName'

const trickSortKeys: Record<string, (r: TrickRow) => string | number> = {
  name: (r) => trickLabel(r.trick).toLowerCase(),
  siteswap: (r) => r.trick.siteswap ?? '',
  props: (r) => r.trick.props ?? 0,
  difficulty: (r) => r.trick.difficulty ?? 0,
}

export function TricksTab() {
  const { t } = useTranslation()
  const tricksQuery = useQuery(trickQueries.library())
  // In the address, like the library's own table.
  const [sortStatus, setSortStatus] = useUrlState('sort')
  if (tricksQuery.isLoading) return <Loader />
  const tricks = tricksQuery.data ?? []
  if (tricks.length === 0) {
    return (
      <Text size="sm" c="dimmed">
        <Trans
          i18nKey="library.noTricksYetAddSomeInThe"
          values={{ entity: entityName('trick', 0) }}
          components={{
            library: (
              <Anchor component={Link} to="/apps/tricks">
                {' '}
              </Anchor>
            ),
          }}
        />
      </Text>
    )
  }
  const rows = tricks.map((trick) => ({ trick }))
  const sorted = [...rows].sort((a, b) =>
    applyDirection(
      compareBy(a, b, trickSortKeys[sortStatus.columnAccessor] ?? trickSortKeys.name),
      sortStatus.direction,
    ),
  )
  return (
    <ResponsiveDataTable<TrickRow>
      records={sorted}
      idAccessor={(r) => r.trick.id}
      sortStatus={sortStatus}
      onSortStatusChange={(status: DataTableSortStatus<TrickRow>) =>
        void setSortStatus({
          columnAccessor: String(status.columnAccessor),
          direction: status.direction,
        })
      }
      highlightOnHover
      verticalSpacing={4}
      renderCard={(row) => <TrickCard row={row} linked withoutLastPracticed />}
      renderCardAside={({ trick }) =>
        trick.siteswap ? <PatternPreview pattern={trick.siteswap} /> : null
      }
      columns={[
        {
          accessor: 'name',
          title: t('shared.trick', 'Trick'),
          sortable: true,
          render: ({ trick }) => (
            <Anchor component={Link} to={trickHref(trick.id)} size="sm">
              {trickLabel(trick)}
            </Anchor>
          ),
        },
        {
          accessor: 'siteswap',
          title: t('shared.siteswap', 'Siteswap'),
          sortable: true,
          render: ({ trick }) => trick.siteswap ?? '',
        },
        {
          accessor: 'props',
          title: t('shared.props', 'Props'),
          sortable: true,
          textAlign: 'right',
          render: ({ trick }) => trick.props ?? '',
        },
        {
          accessor: 'difficulty',
          title: t('shared.difficulty', 'Difficulty'),
          sortable: true,
          textAlign: 'right',
          render: ({ trick }) => trick.difficulty ?? '',
        },
      ]}
    />
  )
}

export function ListsTab() {
  const { t } = useTranslation()
  const [order, setOrder] = useUrlState('listOrder')
  const listsQuery = useQuery(listQueries.list())
  if (listsQuery.isLoading) return <Loader />
  const lists = listsQuery.data ?? []
  return (
    <Stack gap="md">
      <ListGroup
        title={t('shared.yourNoun', 'Your {{noun}}', { noun: entityName('list', 2) })}
        lists={lists.filter((l) => l.owned)}
        empty={
          <Stack gap={2}>
            <Text size="sm" c="dimmed">
              {t('shared.noEntitiesYet', 'No {{entity}} yet.', { entity: entityName('list', 0) })}
            </Text>
            <Text size="sm" c="dimmed">
              {t(
                'library.makeListInTrickLists',
                'Make one in Trick Lists to collect tricks and set goals on them.',
              )}
            </Text>
          </Stack>
        }
        order={order}
        onOrderChange={(o: ListOrder) => void setOrder(o)}
      />
      <ListGroup title={t('shared.saved2', 'Saved')} lists={lists.filter((l) => l.following)} />
    </Stack>
  )
}
