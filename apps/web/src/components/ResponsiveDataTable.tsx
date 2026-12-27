import {
  ActionIcon,
  Box,
  Button,
  Center,
  Checkbox,
  Group,
  Loader,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  TableTr,
  Text,
  Tooltip,
  UnstyledButton,
  VisuallyHidden,
  type TableTrProps,
} from '@mantine/core'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  getClientRect,
  useSensor,
  useSensors,
  type ClientRect,
  type DragEndEvent,
  type MeasuringConfiguration,
} from '@dnd-kit/core'
import {
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  DataTable,
  getRecordId,
  type DataTableColumn,
  type DataTableProps,
  type DataTableSortStatus,
} from 'mantine-datatable'
import {
  createContext,
  isValidElement,
  useContext,
  useLayoutEffect,
  useRef,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { useDisclosure, useLongPress, useMergedRef } from '@mantine/hooks'
import { neutralColor } from '../colors'
import { useIsMobile } from '../hooks/useIsMobile'
import { useTableLayout, type TableLayout } from '../hooks/useTableLayout'
import {
  CardsViewIcon,
  DragHandleIcon,
  GraphViewIcon,
  ListViewIcon,
  SortAscendingIcon,
  SortDescendingIcon,
  TableViewIcon,
} from '../icons'
import classes from './ResponsiveDataTable.module.css'
import stretched from './StretchedLink.module.css'
import { TablePager } from './TablePager'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

type RowExpansion<T> = {
  content: (params: { record: T; index: number; collapse: () => void }) => ReactNode
  expandable?: (params: { record: T; index: number }) => boolean
  trigger?: 'click' | 'always' | 'never'
}

/**
 * The DataTable props the card layout reads. DataTableProps is a union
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
  selectedRecords?: T[]
  onSelectedRecordsChange?: (records: T[]) => void
  onRowClick?: (params: { record: T; index: number; event: MouseEvent }) => void
  rowExpansion?: RowExpansion<T>
}

/** The DataTable props TablePager takes over, in either layout. */
interface PagingProps {
  page?: number
  onPageChange?: (page: number) => void
  totalRecords?: number
  recordsPerPage?: number
  recordsPerPageOptions?: number[]
  onRecordsPerPageChange?: (size: number) => void
}

/** Drag to reorder: what ResponsiveDataTable needs to offer it. */
export interface SortableRecords<T> {
  /** Told a finished drag: the record at index `from` of `records` now belongs at `to`. */
  onMove: (from: number, to: number) => void
  /** Names a record's drag handle for a screen reader, as in "Drag 531 to reorder". */
  handleLabel?: (record: T) => string
  /** Temporarily disables drag while a move is being saved. */
  disabled?: boolean
}

export type ResponsiveDataTableProps<T> = DataTableProps<T> & {
  /**
   * One record as a card. A table's columns do not fit on a phone and
   * scrolling one sideways hides most of it, so there each row becomes a
   * card: lead with what identifies the record, then a line of the rest.
   * With it the user can switch between cards and the table on any
   * screen; without it the records are always a table.
   */
  renderCard?: (record: T) => ReactNode
  /**
   * What a card shows on its right, beside the content: a small picture
   * of the record, such as a pattern's animation.
   */
  renderCardAside?: (record: T) => ReactNode
  /**
   * Lets the user drag the records into a new order, by a handle leading
   * each row and each card; the keyboard moves a focused handle with the
   * arrow keys. All records must be shown: a drag cannot cross a page, so
   * leave pagination out.
   */
  sortable?: SortableRecords<T>
  /** The caller supplies the layout and sort controls in its own toolbar. */
  externalToolbar?: boolean
  /** Records to tint as done, in both layouts, e.g. tricks already added from a picker. */
  highlighted?: (record: T) => boolean
}

/**
 * A mantine-datatable DataTable that can also draw its records as cards,
 * which phones get by default. A Cards / Table toggle above the records
 * switches every table on the device at once (useTableLayout). Sorting,
 * paging, selection, row clicks and row expansion carry over to the cards:
 * the sortable columns become a sort menu, row checkboxes a long press and
 * a checkbox per card, an expandable row a "Show more" toggle (or the
 * content itself, when it is always expanded). `sortable` adds drag to
 * reorder in both layouts. The app's tables look alike: bordered, `xs` row
 * spacing, highlighted on hover, and TablePager below in place of
 * mantine-datatable's footer. Everything else is the DataTable's, unchanged.
 */
export function ResponsiveDataTable<T>({
  renderCard,
  renderCardAside,
  sortable,
  externalToolbar,
  highlighted,
  ...given
}: ResponsiveDataTableProps<T>) {
  const {
    page,
    onPageChange,
    totalRecords,
    recordsPerPage,
    recordsPerPageOptions,
    onRecordsPerPageChange,
    ...rest
  } = given as unknown as PagingProps & Record<string, unknown>
  const props = {
    withTableBorder: true,
    verticalSpacing: 'xs',
    highlightOnHover: true,
    ...rest,
  } as DataTableProps<T>
  const { t } = useTranslation()
  const [layout, setLayout] = useTableLayout()
  const cards = renderCard !== undefined && layout === 'cards'
  const toggle =
    renderCard && !externalToolbar ? <LayoutToggle layout={layout} onChange={setLayout} /> : null
  const idAccessor = props.idAccessor ?? 'id'
  const records = props.records ?? []
  const handleLabel = (record: T) => sortable?.handleLabel?.(record) ?? t('common.dragReorder')
  const { rowClassName } = props
  const tableProps = (
    highlighted
      ? {
          ...props,
          rowClassName: (record: T, index: number) =>
            [
              typeof rowClassName === 'function' ? rowClassName(record, index) : rowClassName,
              highlighted(record) ? classes.highlightedRow : undefined,
            ]
              .filter(Boolean)
              .join(' ') || undefined,
        }
      : props
  ) as DataTableProps<T>

  const content = cards ? (
    <DataCards<T>
      {...(props as CardModeProps<T>)}
      sortStatus={externalToolbar ? undefined : props.sortStatus}
      renderCard={renderCard}
      renderCardAside={renderCardAside}
      highlighted={highlighted}
      toolbar={toggle}
      dragHandle={sortable ? (record) => <DragHandle label={handleLabel(record)} /> : undefined}
    />
  ) : (
    <Stack gap="xs">
      {toggle ? <Group justify="flex-end">{toggle}</Group> : null}
      {sortable && props.columns ? (
        <DataTable<T>
          {...tableProps}
          className={[props.className, classes.sortableTable].filter(Boolean).join(' ')}
          groups={undefined}
          columns={[
            {
              accessor: 'drag-handle',
              title: <VisuallyHidden>{t('common.order')}</VisuallyHidden>,
              width: 1,
              render: (record) => <DragHandle label={handleLabel(record)} />,
            },
            ...(props.columns ?? []),
          ]}
          rowFactory={({ record, rowProps, children, expandedElement }) => (
            <SortableRow
              id={String(getRecordId(record, idAccessor))}
              rowProps={rowProps}
              expandedElement={expandedElement}
            >
              {children}
            </SortableRow>
          )}
        />
      ) : (
        <DataTable<T> {...tableProps} />
      )}
    </Stack>
  )
  const pager =
    page !== undefined &&
    onPageChange &&
    totalRecords !== undefined &&
    recordsPerPage !== undefined ? (
      <TablePager
        total={totalRecords}
        page={page}
        onPageChange={onPageChange}
        pageSize={recordsPerPage}
        pageSizes={recordsPerPageOptions}
        onPageSizeChange={onRecordsPerPageChange}
      />
    ) : null
  if (!sortable)
    return pager ? (
      <Stack gap="xs">
        {content}
        {pager}
      </Stack>
    ) : (
      content
    )
  return (
    <SortableArea
      ids={records.map((r) => String(getRecordId(r, idAccessor)))}
      onMove={sortable.onMove}
      disabled={sortable.disabled}
      layout={cards ? 'cards' : 'table'}
    >
      {content}
    </SortableArea>
  )
}

/**
 * The Cards / Table switch, for every table on the device. With `onShowGraph`
 * a Graph option joins them; `graphShown` says the graph is what is on
 * screen, so neither Cards nor Table is pressed. `listForCards` names the
 * first option a list, where a compact list stands in for the cards.
 */
export function LayoutToggle({
  layout,
  onChange,
  onShowGraph,
  graphShown = false,
  listForCards = false,
}: {
  layout: TableLayout
  onChange: (layout: TableLayout) => void
  onShowGraph?: () => void
  graphShown?: boolean
  listForCards?: boolean
}) {
  const { t } = useTranslation()
  const isMobile = useIsMobile()
  const button = (pressed: boolean, label: string, icon: ReactNode, onClick: () => void) => (
    <Tooltip label={label}>
      <ActionIcon
        variant={pressed ? 'light' : 'default'}
        size={isMobile ? 'input-sm' : 'input-xs'}
        aria-label={label}
        aria-pressed={pressed}
        onClick={onClick}
      >
        {icon}
      </ActionIcon>
    </Tooltip>
  )
  const option = (value: TableLayout, label: string, icon: ReactNode) =>
    button(!graphShown && layout === value, label, icon, () => onChange(value))
  return (
    <ActionIcon.Group role="group" aria-label={t('common.layout')}>
      {listForCards
        ? option('cards', t('common.showList'), <ListViewIcon size={16} />)
        : option('cards', t('common.showCards'), <CardsViewIcon size={16} />)}
      {option('table', t('common.showTable'), <TableViewIcon size={16} />)}
      {onShowGraph
        ? button(graphShown, t('common.showLearningPath'), <GraphViewIcon size={16} />, onShowGraph)
        : null}
    </ActionIcon.Group>
  )
}

/** The drag and drop around the records of a sortable table, in either layout. */
function SortableArea({
  ids,
  onMove,
  disabled,
  layout,
  children,
}: {
  ids: string[]
  onMove: (from: number, to: number) => void
  disabled?: boolean
  layout: TableLayout
  children: ReactNode
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (disabled || !over || active.id === over.id) return
    const from = ids.indexOf(String(active.id))
    const to = ids.indexOf(String(over.id))
    if (from >= 0 && to >= 0) onMove(from, to)
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      measuring={layout === 'table' ? withExpansionMeasuring : undefined}
    >
      <SortableContext
        items={ids}
        disabled={disabled}
        // Cards sit in a grid on a wide screen; rows are one column.
        strategy={layout === 'cards' ? rectSortingStrategy : verticalListSortingStrategy}
      >
        {children}
      </SortableContext>
    </DndContext>
  )
}

/** The sortable item a drag handle belongs to: the row or card around it. */
const SortableItemContext = createContext<ReturnType<typeof useSortable> | null>(null)

function DragHandle({ label }: { label: string }) {
  const isMobile = useIsMobile()
  const item = useContext(SortableItemContext)
  if (!item) return null
  return (
    <ActionIcon
      ref={item.setActivatorNodeRef}
      color={neutralColor}
      size={isMobile ? 'lg' : 'md'}
      aria-label={label}
      // PointerSensor only sees a touch drag if the browser is told not to
      // scroll from the handle instead (dnd-kit's touch-action requirement);
      // without it reordering does nothing on a phone.
      style={{ cursor: 'grab', touchAction: 'none' }}
      {...item.attributes}
      {...item.listeners}
    >
      <DragHandleIcon size={16} />
    </ActionIcon>
  )
}

/**
 * The rows after a record's own that mantine-datatable draws for its
 * expansion, up to the next record's row.
 */
function expansionRows(row: Element | null): HTMLElement[] {
  const rows: HTMLElement[] = []
  for (let next = row?.nextElementSibling; next; next = next.nextElementSibling) {
    if (!(next instanceof HTMLElement) || next.classList.contains('mantine-datatable-row')) break
    rows.push(next)
  }
  return rows
}

/** A row measured with its expansion below it, so a drag makes room for both. */
function measureWithExpansion(element: HTMLElement): ClientRect {
  const rect = getClientRect(element, { ignoreTransform: true })
  const last = expansionRows(element).at(-1)
  if (!last) return rect
  const bottom = getClientRect(last, { ignoreTransform: true }).bottom
  return { ...rect, bottom, height: bottom - rect.top }
}

const withExpansionMeasuring: MeasuringConfiguration = {
  draggable: { measure: measureWithExpansion },
  droppable: { measure: measureWithExpansion },
}

/** A table row that can be dragged, taking its expansion rows along. */
function SortableRow({
  id,
  rowProps,
  expandedElement,
  children,
}: {
  id: string
  rowProps: TableTrProps
  expandedElement?: ReactNode
  children: ReactNode
}) {
  const item = useSortable({ id })
  const rowRef = useRef<HTMLTableRowElement>(null)
  const ref = useMergedRef(rowRef, item.setNodeRef)
  const transform = CSS.Translate.toString(item.transform) ?? ''
  const transition = item.transition ?? ''
  // The expansion is mantine-datatable's own rows after this one, out of
  // React's reach from here; they move with the row.
  useLayoutEffect(() => {
    for (const row of expansionRows(rowRef.current)) {
      row.style.transform = transform
      row.style.transition = transition
      row.toggleAttribute('data-dragging', item.isDragging)
    }
  })
  return (
    <SortableItemContext.Provider value={item}>
      <TableTr
        {...rowProps}
        ref={ref}
        mod={{ dragging: item.isDragging }}
        style={[rowProps.style, { transform, transition }]}
      >
        {children}
      </TableTr>
      {expandedElement}
    </SortableItemContext.Provider>
  )
}

/** A card that can be dragged. */
function SortableCard({ id, children }: { id: string; children: ReactNode }) {
  const item = useSortable({ id })
  return (
    <SortableItemContext.Provider value={item}>
      <Box
        ref={item.setNodeRef}
        className={classes.sortableCard}
        mod={{ dragging: item.isDragging }}
        style={{ transform: CSS.Translate.toString(item.transform), transition: item.transition }}
      >
        {children}
      </Box>
    </SortableItemContext.Provider>
  )
}

function DataCards<T>({
  records = [],
  columns = [],
  idAccessor = 'id',
  fetching,
  noRecordsText = i18next.t('common.noRecords'),
  emptyState,
  sortStatus,
  onSortStatusChange,
  selectedRecords,
  onSelectedRecordsChange,
  onRowClick,
  rowExpansion,
  renderCard,
  renderCardAside,
  highlighted,
  toolbar,
  dragHandle,
}: CardModeProps<T> & {
  renderCard: (record: T) => ReactNode
  renderCardAside?: (record: T) => ReactNode
  highlighted?: (record: T) => boolean
  /** Shown at the end of the controls above the cards. */
  toolbar?: ReactNode
  /** Leads each card with a drag handle; the cards are then sortable. */
  dragHandle?: (record: T) => ReactNode
}) {
  const { t } = useTranslation()
  const isMobile = useIsMobile()
  const controlSize = isMobile ? 'sm' : 'xs'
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
  // A title that is an element around its text (a glossary Term) still names
  // the column, and one in a tooltip (a terse "#") is named by the tooltip.
  const label = (c: DataTableColumn<T>) => {
    if (typeof c.title === 'string') return c.title
    if (isValidElement<{ children?: unknown; label?: unknown }>(c.title)) {
      const { label, children } = c.title.props
      if (typeof label === 'string') return label
      if (typeof children === 'string') return children
    }
    return String(c.accessor)
  }

  const card = (record: T, index: number) => {
    const expandable = rowExpansion && (rowExpansion.expandable?.({ record, index }) ?? true)
    return (
      <DataCard
        selectable={Boolean(onSelectedRecordsChange)}
        selecting={selecting}
        selected={selectedIds.has(idOf(record))}
        highlighted={highlighted?.(record) ?? false}
        onToggle={() => toggle(record)}
        onClick={onRowClick ? (event) => onRowClick({ record, index, event }) : undefined}
        expansion={
          expandable
            ? (collapse: () => void) => rowExpansion.content({ record, index, collapse })
            : undefined
        }
        alwaysExpanded={rowExpansion?.trigger === 'always'}
        handle={dragHandle?.(record)}
        aside={renderCardAside?.(record)}
      >
        {renderCard(record)}
      </DataCard>
    )
  }

  return (
    <Stack gap="xs">
      <Group gap={4} justify="flex-end">
        {onSelectedRecordsChange && !selecting && records.length > 0 ? (
          <Text size="xs" c="dimmed" mr="auto">
            {t('common.pressHoldSelect')}
          </Text>
        ) : null}
        {sortStatus && onSortStatusChange && sortable.length > 0 ? (
          <>
            <Select
              size={controlSize}
              aria-label={t('common.sort')}
              data={sortable.map((c) => ({ value: String(c.accessor), label: label(c) }))}
              value={String(sortStatus.columnAccessor)}
              onChange={(accessor) =>
                accessor && onSortStatusChange({ ...sortStatus, columnAccessor: accessor })
              }
              allowDeselect={false}
              w={140}
            />
            <ActionIcon
              variant="default"
              size={`input-${controlSize}`}
              aria-label={
                sortStatus.direction === 'asc'
                  ? t('common.sortedAscending')
                  : t('common.sortedDescending')
              }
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
        {toolbar ? <Box ml={8}>{toolbar}</Box> : null}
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
        // One column on a phone; as many as fit beside each other on a wider screen.
        <SimpleGrid
          type="container"
          cols={{ base: 1, '40em': 2, '64em': 3 }}
          spacing={6}
          verticalSpacing={6}
          opacity={fetching ? 0.6 : 1}
        >
          {records.map((record, index) =>
            dragHandle ? (
              <SortableCard key={idOf(record)} id={idOf(record)}>
                {card(record, index)}
              </SortableCard>
            ) : (
              <Box key={idOf(record)}>{card(record, index)}</Box>
            ),
          )}
        </SimpleGrid>
      )}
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
  highlighted,
  onToggle,
  onClick,
  expansion,
  alwaysExpanded,
  handle,
  aside,
  children,
}: {
  selectable: boolean
  selecting: boolean
  selected: boolean
  highlighted: boolean
  onToggle: () => void
  onClick?: (event: MouseEvent) => void
  /** What the table shows when the row is expanded, given a way to collapse it. */
  expansion?: (collapse: () => void) => ReactNode
  /** Shows the expansion without a toggle, as the table does with an always expanded row. */
  alwaysExpanded?: boolean
  /** A drag handle, leading the card. */
  handle?: ReactNode
  aside?: ReactNode
  children: ReactNode
}) {
  const { t } = useTranslation()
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
      h="100%"
      className={selectable ? `${stretched.card} ${classes.selectable}` : stretched.card}
      mod={{ selected, highlighted }}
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
          <Checkbox aria-label={t('common.select')} checked={selected} onChange={onToggle} mt={2} />
        ) : null}
        {handle ? <Box ml={-6}>{handle}</Box> : null}
        {content}
        {aside}
      </Group>
      {expansion && alwaysExpanded ? (
        <Box mt="xs">{expansion(collapse)}</Box>
      ) : expansion ? (
        <>
          <Button
            variant="subtle"
            size="compact-xs"
            mt={4}
            onClick={toggleExpanded}
            aria-expanded={expanded}
          >
            {expanded ? t('common.showLess') : t('common.showMore')}
          </Button>
          {expanded ? <Box mt="xs">{expansion(collapse)}</Box> : null}
        </>
      ) : null}
    </Paper>
  )
}
