import { Button, Group, Modal, Stack, Tabs, Text } from '@mantine/core'
import { useState } from 'react'
import type { CommunityCatalogFilters } from '../api/tricks'
import type { SortStatus } from '../lib/urlState'
import type { Trick } from '../api/types'
import { emptyTrickFilter, type TrickRow } from '../lib/trickFilter'
import { CommunityCatalogPanel } from './CommunityCatalogPanel'
import { TrickTable, type TrickTableView } from './TrickTable'
import { DEFAULT_TABLE_PAGE_SIZE } from '../lib/paging'
import { useTranslation } from 'react-i18next'

interface TrickSearchModalProps {
  opened: boolean
  onClose: () => void
  rows: TrickRow[]
  onPick: (trick: Trick) => void
  /** Tricks that the plan or template already contains. */
  exclude?: ReadonlySet<string>
  /** Opens the community scope with the query typed in the quick picker. */
  communitySearch?: string
  /** Keep the dialog open to pick several tricks for a plan. */
  multiple?: boolean
}

/** Advanced search for the library and the community catalog. */
export function TrickSearchModal({ opened, ...props }: TrickSearchModalProps) {
  const { t } = useTranslation()
  return (
    <Modal
      opened={opened}
      onClose={props.onClose}
      title={t('tricks.findTrick')}
      size={1000}
      returnFocus={false}
    >
      {opened ? <TrickSearch {...props} /> : null}
    </Modal>
  )
}

function TrickSearch({
  onClose,
  rows,
  onPick,
  exclude,
  communitySearch,
  multiple = false,
}: Omit<TrickSearchModalProps, 'opened'>) {
  const { t } = useTranslation()
  const [tab, setTab] = useState(communitySearch === undefined ? 'library' : 'community')
  const [library, setLibrary] = useState<TrickTableView>({
    filter: { ...emptyTrickFilter, search: communitySearch?.slice(0, 100) ?? '' },
    sort: { columnAccessor: 'lastPracticedAt', direction: 'desc' },
    page: 1,
    pageSize: DEFAULT_TABLE_PAGE_SIZE,
  })
  const [catalogPage, setCatalogPage] = useState(1)
  const [catalogPageSize, setCatalogPageSize] = useState(DEFAULT_TABLE_PAGE_SIZE)
  const [catalogSort, setCatalogSort] = useState<SortStatus>()
  const { search, props, difficulty } = library.filter
  const changeLibrary = (change: Partial<TrickTableView>) => {
    if (change.filter) setCatalogPage(1)
    setLibrary((current) => ({ ...current, ...change }))
  }
  const changeCatalog = ({
    q,
    props,
    difficulty,
    page,
    pageSize,
    sort,
  }: Partial<CommunityCatalogFilters>) => {
    if (sort) setCatalogSort(sort)
    if (pageSize) setCatalogPageSize(pageSize)
    if (q !== undefined || props !== undefined || difficulty !== undefined) {
      setLibrary((current) => ({
        ...current,
        page: 1,
        filter: {
          ...current.filter,
          search: q ?? current.filter.search,
          props: props ?? current.filter.props,
          difficulty: difficulty ?? current.filter.difficulty,
        },
      }))
    }
    setCatalogPage(page ?? 1)
  }
  // Keep the existing library rows in place while adding to a plan.
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const unavailable = new Set([...(exclude ?? []), ...picked])
  const pick = (trick: Trick) => {
    if (unavailable.has(trick.id)) return
    onPick(trick)
    if (multiple) setPicked((current) => new Set(current).add(trick.id))
    else onClose()
  }

  return (
    <Stack gap="md">
      <Tabs
        value={tab}
        onChange={(value) => setTab(value === 'community' ? 'community' : 'library')}
      >
        <Tabs.List>
          <Tabs.Tab value="library">{t('tricks.myLibrary')}</Tabs.Tab>
          <Tabs.Tab value="community">{t('tricks.community')}</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="library" pt="md">
          <TrickTable
            rows={rows}
            view={library}
            onViewChange={changeLibrary}
            onPick={pick}
            picked={multiple ? unavailable : exclude}
          />
        </Tabs.Panel>
        <Tabs.Panel value="community" pt="md">
          {tab === 'community' ? (
            <CommunityCatalogPanel
              filters={{
                q: search.slice(0, 100),
                props,
                difficulty,
                page: catalogPage,
                pageSize: catalogPageSize,
                sort: catalogSort,
              }}
              onChange={changeCatalog}
              selection={{ onPick: pick, unavailable }}
            />
          ) : null}
        </Tabs.Panel>
      </Tabs>
      {multiple ? (
        <Group justify="space-between">
          <Text size="sm" c="dimmed" aria-live="polite">
            {t('tricks.countAdded', { count: picked.size })}
          </Text>
          <Button size="xs" onClick={onClose}>
            {t('common.done')}
          </Button>
        </Group>
      ) : null}
    </Stack>
  )
}
