import { Anchor, Loader, Stack, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { trickLabel, trickQueries } from '../../api/tricks'
import { listQueries } from '../../api/lists'
import { ResponsiveDataTable } from '../../components/ResponsiveDataTable'
import { TrickCard } from '../../components/TrickTable'
import { PatternPreview } from '../../components/PatternPreview'
import { fromTrickAnimation, trickAnimatorProp } from '../../lib/animatorSettings'
import {
  DEFAULT_TABLE_PAGE_SIZE,
  pageCountOf,
  pageSliceOf,
  TABLE_PAGE_SIZES,
} from '../../lib/paging'
import { applyDirection, compareBy } from '../../lib/tableSort'
import type { TrickRow } from '../../lib/trickFilter'
import type { DataTableSortStatus } from 'mantine-datatable'
import { ListGroup } from '../../components/TrickListsPanel'
import { trickHref } from '../../lib/routes'
import type { ListOrder } from '../../lib/listSort'
import { useUrlState } from '../../lib/urlState'
import { Trans, useTranslation } from 'react-i18next'
import { noun } from '../../lib/noun'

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
  const [page, setPage] = useUrlState('page')
  const [pageSize, setPageSize] = useUrlState('pageSize', DEFAULT_TABLE_PAGE_SIZE)
  if (tricksQuery.isLoading) return <Loader />
  const tricks = tricksQuery.data ?? []
  if (tricks.length === 0) {
    return (
      <Text size="sm" c="dimmed">
        <Trans
          i18nKey="profile.noEntityYet"
          values={{ entity: noun('trick', 0) }}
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
  const sorted = rows.toSorted((a, b) =>
    applyDirection(
      compareBy(a, b, trickSortKeys[sortStatus.columnAccessor] ?? trickSortKeys.name),
      sortStatus.direction,
    ),
  )
  const currentPage = Math.min(page, pageCountOf(sorted.length, pageSize))
  return (
    <ResponsiveDataTable<TrickRow>
      records={pageSliceOf(sorted, currentPage, pageSize)}
      totalRecords={sorted.length}
      recordsPerPage={pageSize}
      page={currentPage}
      onPageChange={(p) => void setPage(p)}
      recordsPerPageOptions={TABLE_PAGE_SIZES}
      onRecordsPerPageChange={(size) => {
        void setPageSize(size)
        void setPage(null)
      }}
      idAccessor={(r) => r.trick.id}
      sortStatus={sortStatus}
      onSortStatusChange={(status: DataTableSortStatus<TrickRow>) => {
        void setSortStatus({
          columnAccessor: String(status.columnAccessor),
          direction: status.direction,
        })
        void setPage(null)
      }}
      highlightOnHover
      verticalSpacing={4}
      renderCard={(row) => <TrickCard row={row} linked withoutLastPracticed />}
      renderCardAside={({ trick }) =>
        trick.siteswap ? (
          <PatternPreview
            pattern={trick.siteswap}
            motion={fromTrickAnimation(trick.animation, trick.prop)}
            prop={trickAnimatorProp(trick.animation, trick.prop)}
          />
        ) : null
      }
      columns={[
        {
          accessor: 'name',
          title: noun('trick', 1, 'title'),
          sortable: true,
          render: ({ trick }) => (
            <Anchor component={Link} to={trickHref(trick.id)} size="sm">
              {trickLabel(trick)}
            </Anchor>
          ),
        },
        {
          accessor: 'siteswap',
          title: t('common.notation'),
          sortable: true,
          render: ({ trick }) => trick.siteswap ?? '',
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
          title: t('common.difficulty'),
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
        title={t('common.noun', { noun: noun('list', 2) })}
        lists={lists.filter((l) => l.owned)}
        empty={
          <Stack gap={2}>
            <Text size="sm" c="dimmed">
              {t('common.noEntityYet', { entity: noun('list', 0) })}
            </Text>
            <Text size="sm" c="dimmed">
              {t('profile.makeTrickLists')}
            </Text>
          </Stack>
        }
        order={order}
        onOrderChange={(o: ListOrder) => void setOrder(o)}
      />
      <ListGroup title={t('common.saved')} lists={lists.filter((l) => l.following)} />
    </Stack>
  )
}
