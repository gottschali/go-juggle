import { ActionIcon, Button, Group, Loader, Paper, Stack, Text } from '@mantine/core'
import { DeleteIcon, DragHandleIcon, RemoveIcon } from '../icons'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { isClosedSequence, type JugglingCard } from '../lib/jugglingCards'
import { countPatterns } from '../lib/jugglingCardsCounting'
import { cardQueries, siteswapFromCards } from '../lib/jugglingCardsSiteswap'
import { JugglingCardsDiagram } from './JugglingCardDiagram'
import { SiteswapLink } from './SiteswapLink'
import classes from './JugglingCardsSequence.module.css'
import { dangerColor, invalidColor, neutralColor } from '../colors'

interface JugglingCardsSequenceProps {
  balls: number
  multiplex: number
  selected: JugglingCard[]
  onReorder: (next: JugglingCard[]) => void
  onRemove: (index: number) => void
  onClear: () => void
}

const compositionLabel = (composition: number[]) =>
  composition.length === 0 ? '∅' : `(${composition.join(', ')})`

export function JugglingCardsSequence({
  balls,
  multiplex,
  selected,
  onReorder,
  onRemove,
  onClear,
}: JugglingCardsSequenceProps) {
  // A plain PointerSensor covers touch input too (it listens for pointer
  // events, not the legacy mouse-only HTML5 DnD API), which is what makes
  // this work on mobile.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const ids = selected.map((_, index) => String(index))
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  // The card under the pointer, in the diagram or in the list below it.
  const [hoveredRow, setHoveredRow] = useState<number | null>(null)
  // How many distinct juggling patterns of this exact period these cards can
  // produce (Butler-Choi-Kim-Seo transfer-matrix + Mobius inversion) - a
  // "how many possibilities" companion to the count of individual cards
  // shown above the palette.
  const patternCount = useMemo(
    () => (selected.length > 0 ? countPatterns(balls, multiplex, selected.length) : null),
    [balls, multiplex, selected.length],
  )

  const closed = isClosedSequence(selected)
  const throws = closed ? siteswapFromCards(selected) : null
  // Validity is delegated to the siteswap WASM module, hence a query rather
  // than a plain synchronous call.
  const notationQuery = useQuery({
    ...cardQueries.notation(throws ?? []),
    enabled: throws !== null,
  })
  const { notation, isValid } = notationQuery.data ?? { notation: '', isValid: false }
  const averageHeight = throws ? throws.flat().reduce((a, b) => a + b, 0) / throws.length : null
  const ballsMismatch = averageHeight !== null && averageHeight !== balls

  if (selected.length === 0) {
    return (
      <Text ta="center" c="dimmed" py="xl">
        Pick cards above to build a juggling sequence.
      </Text>
    )
  }

  const handleDragStart = (event: DragStartEvent) => {
    setActiveIndex(ids.indexOf(String(event.active.id)))
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveIndex(null)
    if (!over || active.id === over.id) return
    const from = ids.indexOf(String(active.id))
    const to = ids.indexOf(String(over.id))
    if (from === -1 || to === -1) return
    onReorder(arrayMove(selected, from, to))
  }

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Text fw={600}>
          Sequence{' '}
          <Text component="span" size="sm" c="dimmed">
            (drag to reorder)
          </Text>
        </Text>
        <Button
          size="compact-sm"
          variant="light"
          color={dangerColor}
          leftSection={<DeleteIcon size={14} />}
          onClick={onClear}
        >
          Clear
        </Button>
      </Group>

      {patternCount !== null && (
        <Text size="sm" c="dimmed">
          {patternCount.toString()} distinct juggling pattern{patternCount === 1n ? '' : 's'} of
          period {selected.length} are possible with these cards.
        </Text>
      )}

      <Paper p="xs">
        <JugglingCardsDiagram
          cards={selected}
          cyclic={closed}
          numbered
          highlightCard={hoveredRow}
          onHoverCard={setHoveredRow}
          onMove={(from, to) => onReorder(arrayMove(selected, from, to))}
        />
      </Paper>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        autoScroll={false}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <Stack gap="xs">
            {selected.map((card, index) => (
              <SequenceRow
                key={index}
                id={String(index)}
                index={index}
                card={card}
                active={hoveredRow === index}
                onHover={setHoveredRow}
                onRemove={() => onRemove(index)}
              />
            ))}
          </Stack>
        </SortableContext>
        <DragOverlay>
          {activeIndex !== null ? (
            <Paper p="xs" className={classes.overlayRow}>
              <SequenceRowContent index={activeIndex} card={selected[activeIndex]} />
            </Paper>
          ) : null}
        </DragOverlay>
      </DndContext>

      {!closed ? (
        <Text c="dimmed" ta="center">
          Return to {compositionLabel(selected[0].arrival)} to close the loop.
        </Text>
      ) : throws !== null && notationQuery.isPending ? (
        <Group justify="center" gap="xs">
          <Loader />
        </Group>
      ) : !isValid || throws === null ? (
        <Text c={invalidColor} ta="center">
          This card walk does not resolve to a valid siteswap.
        </Text>
      ) : (
        <Stack align="center" gap={4}>
          <SiteswapLink pattern={notation} />
          {ballsMismatch && (
            <Text size="sm" c={invalidColor}>
              The active throws only use {averageHeight} balls (some balls are parked aloft for the
              whole period).
            </Text>
          )}
        </Stack>
      )}
    </Stack>
  )
}

interface SequenceRowContentProps {
  index: number
  card: JugglingCard
  onRemove?: () => void
  handleProps?: Record<string, unknown>
}

function SequenceRowContent({ index, card, onRemove, handleProps }: SequenceRowContentProps) {
  return (
    <Group justify="space-between" wrap="nowrap">
      <Group gap="xs" wrap="nowrap">
        <ActionIcon
          color={neutralColor}
          className={classes.handle}
          aria-label={`Reorder card ${index + 1}`}
          data-testid={`sequence-chip-${index}`}
          {...handleProps}
        >
          <DragHandleIcon size={16} />
        </ActionIcon>
        <Text size="sm" ff="monospace">
          C{index + 1}: {compositionLabel(card.arrival)}&rarr;{compositionLabel(card.departure)}
        </Text>
      </Group>
      {onRemove && (
        <ActionIcon
          size="sm"
          color={dangerColor}
          variant="transparent"
          onClick={onRemove}
          aria-label={`Remove card ${index + 1}`}
        >
          <RemoveIcon size={14} />
        </ActionIcon>
      )}
    </Group>
  )
}

interface SequenceRowProps {
  id: string
  index: number
  card: JugglingCard
  active: boolean
  onHover: (index: number | null) => void
  onRemove: () => void
}

function SequenceRow({ id, index, card, active, onHover, onRemove }: SequenceRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  })

  return (
    <Paper
      ref={setNodeRef}
      p="xs"
      className={isDragging ? `${classes.row} ${classes.dragging}` : classes.row}
      data-active={active || undefined}
      onPointerEnter={() => onHover(index)}
      onPointerLeave={() => onHover(null)}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <SequenceRowContent
        index={index}
        card={card}
        onRemove={onRemove}
        handleProps={{ ...attributes, ...listeners }}
      />
    </Paper>
  )
}
