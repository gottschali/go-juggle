import { Group, Pagination, Select, Text } from '@mantine/core'
import { useIsMobile } from '../hooks/useIsMobile'
import { ALL_ROWS, pageCountOf } from '../lib/paging'
import { useTranslation } from 'react-i18next'

interface TablePagerProps {
  total: number
  /** Leaves out which records are shown: the total is a guess, or the page did not load. */
  hideCount?: boolean
  /** From 1. */
  page: number
  onPageChange: (page: number) => void
  /** Rows per page; ALL_ROWS puts them on one. */
  pageSize: number
  /** The sizes to choose from; without them the size is fixed. */
  pageSizes?: readonly number[]
  onPageSizeChange?: (pageSize: number) => void
}

/**
 * Which records are shown, how many a page holds, and the pages, below any
 * paged records: ResponsiveDataTable's in both layouts, or a list or grid of
 * its own. Nothing while they all fit on the smallest page.
 */
export function TablePager({
  total,
  hideCount = false,
  page,
  onPageChange,
  pageSize,
  pageSizes,
  onPageSizeChange,
}: TablePagerProps) {
  const { t } = useTranslation()
  const isMobile = useIsMobile()
  // Everything fits on the smallest page: there is nothing to choose.
  const smallest = Math.min(...[pageSize, ...(pageSizes ?? [])].filter((n) => n !== ALL_ROWS))
  if (total <= smallest) return null
  const pageCount = pageCountOf(total, pageSize)
  const first = pageSize === ALL_ROWS ? 1 : (page - 1) * pageSize + 1
  const last = pageSize === ALL_ROWS ? total : Math.min(page * pageSize, total)

  return (
    <Group justify="space-between" gap="xs" wrap="wrap">
      {hideCount ? null : (
        <Text size="xs" c="dimmed" style={{ fontVariantNumeric: 'tabular-nums' }}>
          {t('common.pager.showingFirstLast', { first, last, total })}
        </Text>
      )}
      {pageSizes && onPageSizeChange ? (
        <Select
          aria-label={t('common.pager.resultsPerPage')}
          data={pageSizes.map((value) => ({
            value: String(value),
            label:
              value === ALL_ROWS ? t('common.pager.all') : t('common.pager.valuePage', { value }),
          }))}
          value={String(pageSize)}
          onChange={(value) => value && onPageSizeChange(Number(value))}
          size="xs"
          w={110}
          allowDeselect={false}
          comboboxProps={{ withinPortal: true }}
        />
      ) : null}
      {pageCount > 1 ? (
        <Pagination
          total={pageCount}
          value={page}
          onChange={onPageChange}
          size="sm"
          // Many pages fit one line on a phone.
          siblings={isMobile ? 0 : 1}
          getControlProps={(control) => ({
            'aria-label':
              control === 'previous'
                ? t('common.pager.previousPage')
                : control === 'next'
                  ? t('common.pager.nextPage')
                  : undefined,
          })}
        />
      ) : null}
    </Group>
  )
}
