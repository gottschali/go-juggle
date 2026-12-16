import { Group, Pagination, Select, Text } from '@mantine/core'
import { DEFAULT_PAGE_SIZE, PAGE_SIZES, pageCountOf, pageSizeOf } from '../lib/paging'
import { useTranslation } from 'react-i18next'

interface GeneratorResultsPagerProps {
  total: number
  page: number
  onPageChange: (page: number) => void
  pageSize: string
  onPageSizeChange: (pageSize: string) => void
}

/**
 * Page picker for the result list. A generation can easily produce tens of
 * thousands of patterns, and rendering them all at once is what makes the
 * results panel janky long after the search itself has finished.
 */
export function GeneratorResultsPager({
  total,
  page,
  onPageChange,
  pageSize,
  onPageSizeChange,
}: GeneratorResultsPagerProps) {
  const { t } = useTranslation()
  const size = pageSizeOf(pageSize)
  const pageCount = pageCountOf(total, size)
  const first = size <= 0 ? 1 : (page - 1) * size + 1
  const last = size <= 0 ? total : Math.min(page * size, total)

  return (
    <Group justify="space-between" gap="xs" wrap="wrap">
      <Text size="xs" c="dimmed" style={{ fontVariantNumeric: 'tabular-nums' }}>
        {total === 0
          ? t('generator.noResults', 'No results')
          : t('generator.showingFirstLastOfTotal', 'Showing {{first}}–{{last}} of {{total}}', {
              first,
              last,
              total,
            })}
      </Text>
      <Group gap="xs" wrap="nowrap">
        <Select
          aria-label={t('generator.resultsPerPage', 'Results per page')}
          data={PAGE_SIZES.map((value) => ({
            value,
            label:
              value === 'all'
                ? t('generator.all', 'All')
                : t('generator.valuePage', '{{value}} / page', { value }),
          }))}
          value={pageSize}
          onChange={(value) => onPageSizeChange(value ?? DEFAULT_PAGE_SIZE)}
          size="xs"
          w={110}
          allowDeselect={false}
          comboboxProps={{ withinPortal: true }}
        />
        {pageCount > 1 ? (
          <Pagination
            total={pageCount}
            value={page}
            onChange={onPageChange}
            size="sm"
            siblings={1}
            withEdges
          />
        ) : null}
      </Group>
    </Group>
  )
}
