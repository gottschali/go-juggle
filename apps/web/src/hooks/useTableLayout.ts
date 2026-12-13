import { useLocalStorage } from '@mantine/hooks'
import { useIsMobile } from './useIsMobile'

/** How a table's records are drawn: a card each, or rows of a table. */
export type TableLayout = 'cards' | 'table'

const storageKey = 'table-layout'

/** The stored choice, or null for none (or one this version does not know). */
export function parseTableLayout(value: string | undefined): TableLayout | null {
  try {
    const parsed: unknown = value === undefined ? null : JSON.parse(value)
    return parsed === 'cards' || parsed === 'table' ? parsed : null
  } catch {
    return null
  }
}

/** The layout to draw: the user's choice, or until they make one, cards on a phone only. */
export function resolveTableLayout(stored: TableLayout | null, isMobile: boolean): TableLayout {
  return stored ?? (isMobile ? 'cards' : 'table')
}

/**
 * The Cards / Table choice of every ResponsiveDataTable, one per device
 * (localStorage, not the URL: a device preference, ADR 0009). Choosing on
 * one table changes them all, in this tab and the others.
 */
export function useTableLayout(): [TableLayout, (layout: TableLayout) => void] {
  const isMobile = useIsMobile()
  const [stored, setStored] = useLocalStorage<TableLayout | null>({
    key: storageKey,
    defaultValue: null,
    // Read on the first render, so a table chosen as cards does not flash as a table.
    getInitialValueInEffect: false,
    deserialize: parseTableLayout,
  })
  return [resolveTableLayout(stored, isMobile), setStored]
}
