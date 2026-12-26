import { Group, Pagination, Select, Text } from '@mantine/core'
import { pageCountOf, pageSizeOf } from '../lib/paging'
import { useTranslation } from 'react-i18next'

interface TablePagerProps {
  total: number
  /** From 1. */
  page: number
  onPageChange: (page: number) => void
  /** Rows per page, as held in the select: a number, or "all". */
  pageSize: string
  /** The sizes to choose from; without them the size is fixed. */
  pageSizes?: readonly string[]
  onPageSizeChange?: (pageSize: string) => void
}

/**
 * Which records are shown, how many a page holds, and the pages: for records
 * drawn without mantine-datatable's own footer, as cards or as a list.
 */
export function TablePager({
  total,
  page,
  onPageChange,
  pageSize,
  pageSizes,
  onPageSizeChange,
}: TablePagerProps) {
  const { t } = useTranslation()
  const size = pageSizeOf(pageSize)
  const pageCount = pageCountOf(total, size)
  const first = size <= 0 ? 1 : (page - 1) * size + 1
  const last = size <= 0 ? total : Math.min(page * size, total)

  return (
    <Group justify="space-between" gap="xs" wrap="wrap">
      <Text size="xs" c="dimmed" style={{ fontVariantNumeric: 'tabular-nums' }}>
        {total === 0
          ? t('common.pager.noResults')
          : t('common.pager.showingFirstLast', {
              first,
              last,
              total,
            })}
      </Text>
      {pageSizes && onPageSizeChange ? (
        <Select
          aria-label={t('common.pager.resultsPerPage')}
          data={pageSizes.map((value) => ({
            value,
            label: value === 'all' ? t('common.pager.all') : t('common.pager.valuePage', { value }),
          }))}
          value={pageSize}
          onChange={(value) => value && onPageSizeChange(value)}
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
          siblings={1}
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
