/**
 * A record whose values are each made when first read, and then kept: a page
 * that animates one style does not work out all of them as it loads. Listing
 * the values (Object.entries, a spread) makes them all.
 */
export function lazyRecord<T>(make: Record<string, () => T>): Record<string, T> {
  const record: Record<string, T> = {}
  for (const [key, value] of Object.entries(make)) {
    Object.defineProperty(record, key, {
      enumerable: true,
      configurable: true,
      get() {
        const made = value()
        Object.defineProperty(record, key, { enumerable: true, value: made })
        return made
      },
    })
  }
  return record
}
