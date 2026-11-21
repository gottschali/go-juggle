import {
  ActionIcon,
  Box,
  Button,
  Center,
  Checkbox,
  Group,
  Loader,
  Pagination,
  Paper,
  Select,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core'
import {
  DataTable,
  getRecordId,
  type DataTableColumn,
  type DataTableProps,
  type DataTableSortStatus,
} from 'mantine-datatable'
import { isValidElement, useRef, type MouseEvent, type ReactNode } from 'react'
import { useDisclosure, useLongPress } from '@mantine/hooks'
import { useIsMobile } from '../hooks/useIsMobile'
import { SortAscendingIcon, SortDescendingIcon } from '../icons'
import classes from './ResponsiveDataTable.module.css'

/**
 * The DataTable props the phone layout reads. DataTableProps is a union
 * (pagination, sorting and selection are each all-or-nothing), so they are
 * picked from it loosely here rather than destructured.
 */
interface CardModeProps<T> {
  records?: T[]
  columns?: DataTableColumn<T>[]
  idAccessor?: DataTableProps<T>['idAccessor']
  fetching?: boolean
  noRecordsText?: string
  emptyState?: ReactNode
  sortStatus?: DataTableSortStatus<T>
  onSortStatusChange?: (status: DataTableSortStatus<T>) => void
  page?: number
  onPageChange?: (page: number) => void
  totalRecords?: number
  recordsPerPage?: number
  selectedRecords?: T[]
  onSelectedRecordsChange?: (records: T[]) => void
  onRowClick?: (params: { record: T; index: number; event: MouseEvent }) => void
  rowExpansion?: {
    content: (params: { record: T; index: number; collapse: () => void }) => ReactNode
  }
}

export type ResponsiveDataTableProps<T> = DataTableProps<T> & {
  /**
   * One record as a card, for a phone. A table's columns do not fit there
   * and scrolling one sideways hides most of it, so each row becomes a
   * card: lead with what identifies the record, then a line of the rest.
   */
  renderCard: (record: T) => ReactNode
  /**
   * What a card shows on its right, beside the content: a small picture
   * of the record, such as a pattern's animation.
   */
  renderCardAside?: (record: T) => ReactNode
}

/**
 * A mantine-datatable DataTable that becomes a list of cards below the
 * sm breakpoint. Sorting, paging, selection, row clicks and row expansion
 * carry over: the sortable columns become a sort menu, row checkboxes a
 * long press and a checkbox per card, an expandable row a "Show more"
 * toggle. Everything else is the DataTable's, unchanged, on a wider screen.
 */
export function ResponsiveDataTable<T>({
  renderCard,
  renderCardAside,
  ...props
}: ResponsiveDataTableProps<T>) {
  const isMobile = useIsMobile()
  if (!isMobile) return <DataTable<T> {...(props as DataTableProps<T>)} />
  return (
    <DataCards<T>
      {...(props as CardModeProps<T>)}
      renderCard={renderCard}
      renderCardAside={renderCardAside}
    />
  )
}

function DataCards<T>({
  records = [],
  columns = [],
  idAccessor = 'id',
  fetching,
  noRecordsText = 'No records',
  emptyState,
  sortStatus,
  onSortStatusChange,
  page,
  onPageChange,
  totalRecords,
  recordsPerPage,
  selectedRecords,
  onSelectedRecordsChange,
  onRowClick,
  rowExpansion,
  renderCard,
  renderCardAside,
}: CardModeProps<T> & Pick<ResponsiveDataTableProps<T>, 'renderCard' | 'renderCardAside'>) {
  const idOf = (record: T) => String(getRecordId(record, idAccessor))
  const sortable = columns.filter((c) => c.sortable)
  const selectedIds = new Set((selectedRecords ?? []).map(idOf))
  const toggle = (record: T) => {
    if (!onSelectedRecordsChange) return
    const id = idOf(record)
    onSelectedRecordsChange(
      selectedIds.has(id)
        ? (selectedRecords ?? []).filter((r) => idOf(r) !== id)
        : [...(selectedRecords ?? []), record],
    )
  }
  // Selection mode: on from the first long-pressed card until nothing is
  // selected, so a phone shows no checkboxes until they are wanted.
  const selecting = selectedIds.size > 0
  const pages =
    totalRecords !== undefined && recordsPerPage ? Math.ceil(totalRecords / recordsPerPage) : 0
  // A title that is an element around its text (a glossary Term) still names the column.
  const label = (c: DataTableColumn<T>) =>
    typeof c.title === 'string'
      ? c.title
      : isValidElement<{ children?: unknown }>(c.title) &&
          typeof c.title.props.children === 'string'
        ? c.title.props.children
        : String(c.accessor)

  return (
    <Stack gap="xs">
      <Group gap={4} justify="flex-end">
        {onSelectedRecordsChange && !selecting && records.length > 0 ? (
          <Text size="xs" c="dimmed" mr="auto">
            Press and hold to select
          </Text>
        ) : null}
        {sortStatus && onSortStatusChange && sortable.length > 0 ? (
          <>
            <Select
              size="xs"
              aria-label="Sort by"
              data={sortable.map((c) => ({ value: String(c.accessor), label: label(c) }))}
              value={String(sortStatus.columnAccessor)}
              onChange={(accessor) =>
                accessor && onSortStatusChange({ ...sortStatus, columnAccessor: accessor })
              }
              allowDeselect={false}
              w={170}
            />
            <ActionIcon
              variant="default"
              size="input-xs"
              aria-label={sortStatus.direction === 'asc' ? 'Sorted ascending' : 'Sorted descending'}
              onClick={() =>
                onSortStatusChange({
                  ...sortStatus,
                  direction: sortStatus.direction === 'asc' ? 'desc' : 'asc',
                })
              }
            >
              {sortStatus.direction === 'asc' ? (
                <SortAscendingIcon size={14} />
              ) : (
                <SortDescendingIcon size={14} />
              )}
            </ActionIcon>
          </>
        ) : null}
      </Group>

      {fetching && records.length === 0 ? (
        <Center mih={120}>
          <Loader />
        </Center>
      ) : records.length === 0 ? (
        <Center mih={120}>
          {emptyState ?? (
            <Text size="sm" c="dimmed">
              {noRecordsText}
            </Text>
          )}
        </Center>
      ) : (
        <Stack gap={6} opacity={fetching ? 0.6 : 1}>
          {records.map((record, index) => (
            <DataCard
              key={idOf(record)}
              selectable={Boolean(onSelectedRecordsChange)}
              selecting={selecting}
              selected={selectedIds.has(idOf(record))}
              onToggle={() => toggle(record)}
              onClick={onRowClick ? (event) => onRowClick({ record, index, event }) : undefined}
              expansion={
                rowExpansion
                  ? (collapse: () => void) => rowExpansion.content({ record, index, collapse })
                  : undefined
              }
              aside={renderCardAside?.(record)}
            >
              {renderCard(record)}
            </DataCard>
          ))}
        </Stack>
      )}

      {page !== undefined && onPageChange && pages > 1 ? (
        <Group justify="center">
          <Pagination size="sm" total={pages} value={page} onChange={onPageChange} />
        </Group>
      ) : null}
    </Stack>
  )
}

/**
 * One card. A long press selects it and starts selection mode; while
 * selecting, a tap anywhere on a card toggles it instead of following its
 * links or controls, and checkboxes show the state.
 */
function DataCard({
  selectable,
  selecting,
  selected,
  onToggle,
  onClick,
  expansion,
  aside,
  children,
}: {
  selectable: boolean
  selecting: boolean
  selected: boolean
  onToggle: () => void
  onClick?: (event: MouseEvent) => void
  /** What the table shows when the row is expanded, given a way to collapse it. */
  expansion?: (collapse: () => void) => ReactNode
  aside?: ReactNode
  children: ReactNode
}) {
  const [expanded, { toggle: toggleExpanded, close: collapse }] = useDisclosure(false)
  // The click that ends a long press would otherwise toggle the card
  // straight back.
  const longPressed = useRef(false)
  const longPress = useLongPress(
    () => {
      if (!selectable || selecting) return
      longPressed.current = true
      onToggle()
    },
    { cancelOnMove: true },
  )
  const content = onClick ? (
    <UnstyledButton className={classes.body} onClick={onClick}>
      {children}
    </UnstyledButton>
  ) : (
    <div className={classes.body}>{children}</div>
  )
  return (
    <Paper
      data-card
      radius="md"
      p="sm"
      className={selectable ? classes.selectable : undefined}
      mod={{ selected }}
      {...(selectable ? longPress : {})}
      onClickCapture={(event) => {
        if (longPressed.current) {
          longPressed.current = false
          event.preventDefault()
          event.stopPropagation()
        } else if (selecting) {
          event.preventDefault()
          event.stopPropagation()
          onToggle()
        }
      }}
    >
      <Group gap="sm" wrap="nowrap" align="flex-start">
        {selecting ? (
          <Checkbox aria-label="Select" checked={selected} onChange={onToggle} mt={2} />
        ) : null}
        {content}
        {aside}
      </Group>
      {expansion ? (
        <>
          <Button
            variant="subtle"
            size="compact-xs"
            mt={4}
            onClick={toggleExpanded}
            aria-expanded={expanded}
          >
            {expanded ? 'Show less' : 'Show more'}
          </Button>
          {expanded ? <Box mt="xs">{expansion(collapse)}</Box> : null}
        </>
      ) : null}
    </Paper>
  )
}
