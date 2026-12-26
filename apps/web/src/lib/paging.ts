/** "All" is a real choice for a page size, so it is held as a string. */
export const PAGE_SIZES = ['25', '50', '100', '250', 'all'] as const

export const DEFAULT_PAGE_SIZE = '50'

/** Rows per page of a table, unless it has reason for others. */
export const TABLE_PAGE_SIZES = [10, 25, 50, 100]
export const DEFAULT_TABLE_PAGE_SIZE = 25

/** How many results one page holds; 0 means every result fits on page 1. */
export const pageSizeOf = (value: string): number => (value === 'all' ? 0 : Number(value))

export function pageCountOf(total: number, pageSize: number): number {
  if (pageSize <= 0) return 1
  return Math.max(1, Math.ceil(total / pageSize))
}

export function pageSliceOf<T>(items: T[], page: number, pageSize: number): T[] {
  if (pageSize <= 0) return items
  const start = (page - 1) * pageSize
  return items.slice(start, start + pageSize)
}
