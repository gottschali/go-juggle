/** What shows a date in the reader's locale. */
export type DateFormat = Pick<Intl.DateTimeFormat, 'format'>

/**
 * A date format, made when it is first used and kept: `toLocaleDateString`
 * makes a new one on every call. A module may hold one, where an
 * `Intl.DateTimeFormat` of its own would be made on import: the first on a
 * page takes a phone 0.1 to 0.2 s, for its locale's data.
 */
export function lazyDateFormat(options: Intl.DateTimeFormatOptions): DateFormat {
  let made: Intl.DateTimeFormat | undefined
  return {
    format: (date) => (made ??= new Intl.DateTimeFormat(undefined, options)).format(date),
  }
}

/** A local date as YYYY-MM-DD. */
export const isoDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
