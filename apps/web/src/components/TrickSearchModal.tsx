import { Button, Group, Modal, Stack, Tabs, Text } from '@mantine/core'
import { useState } from 'react'
import type { CommunityCatalogFilters } from '../api/tricks'
import type { Trick } from '../api/types'
import { emptyTrickFilter, type TrickRow } from '../lib/trickFilter'
import { CommunityCatalogPanel } from './CommunityCatalogPanel'
import { DEFAULT_TRICK_PAGE_SIZE, TrickTable, type TrickTableView } from './TrickTable'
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
      title={t('trick.findATrick', 'Find a trick')}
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
    pageSize: DEFAULT_TRICK_PAGE_SIZE,
  })
  const [catalogPage, setCatalogPage] = useState(1)
  const { search, props, difficulty } = library.filter
  const changeLibrary = (change: Partial<TrickTableView>) => {
    if (change.filter) setCatalogPage(1)
    setLibrary((current) => ({ ...current, ...change }))
  }
  const changeCatalog = ({ q, props, difficulty, page }: Partial<CommunityCatalogFilters>) => {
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
          <Tabs.Tab value="library">{t('shared.myLibrary', 'My library')}</Tabs.Tab>
          <Tabs.Tab value="community">{t('shared.community', 'Community')}</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="library" pt="md">
          <TrickTable rows={rows} view={library} onViewChange={changeLibrary} onPick={pick} />
        </Tabs.Panel>
        <Tabs.Panel value="community" pt="md">
          {tab === 'community' ? (
            <CommunityCatalogPanel
              filters={{ q: search.slice(0, 100), props, difficulty, page: catalogPage }}
              onChange={changeCatalog}
              selection={{ onPick: pick, unavailable }}
            />
          ) : null}
        </Tabs.Panel>
      </Tabs>
      {multiple ? (
        <Group justify="space-between">
          <Text size="sm" c="dimmed" aria-live="polite">
            {t('shared.countAdded', {
              defaultValue_zero: 'Select tricks to add them',
              defaultValue_other: '{{count}} added',
              count: picked.size,
            })}
          </Text>
          <Button size="xs" onClick={onClose}>
            {t('common:done', 'Done')}
          </Button>
        </Group>
      ) : null}
    </Stack>
  )
}
