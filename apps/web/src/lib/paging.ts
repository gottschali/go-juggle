/** The page size that puts every row on one page: "All". */
export const ALL_ROWS = 0

/** Results per page of the generator, whose lists run long. */
export const PAGE_SIZES = [25, 50, 100, 250, ALL_ROWS]
export const DEFAULT_PAGE_SIZE = 50

/** Rows per page of a table, unless it has reason for others. */
export const TABLE_PAGE_SIZES = [10, 25, 50, 100, ALL_ROWS]
export const DEFAULT_TABLE_PAGE_SIZE = 25

/**
 * Rows per page of a table that reads from the server page by page, or for
 * each row it shows. No "All": it could be any number of rows or requests.
 */
export const SERVER_PAGE_SIZES = [10, 25, 50, 100]

/** The size to ask the server for: the URL's can be one it does not offer. */
export const serverPageSize = (size: number): number =>
  SERVER_PAGE_SIZES.includes(size) ? size : DEFAULT_TABLE_PAGE_SIZE

export function pageCountOf(total: number, pageSize: number): number {
  if (pageSize <= 0) return 1
  return Math.max(1, Math.ceil(total / pageSize))
}

export function pageSliceOf<T>(items: T[], page: number, pageSize: number): T[] {
  if (pageSize <= 0) return items
  const start = (page - 1) * pageSize
  return items.slice(start, start + pageSize)
}
