import { ActionIcon, Badge, Button, Group, Stack, Text } from '@mantine/core'
import { TrashIcon } from '@phosphor-icons/react/dist/icons/Trash'
import { XIcon } from '@phosphor-icons/react/dist/icons/X'
import { useState, type PointerEvent as ReactPointerEvent } from 'react'
import { isClosedSequence, type JugglingCard } from '../lib/jugglingCards'
import { formatThrows, siteswapFromCards } from '../lib/jugglingCardsSiteswap'
import { JugglingCardDiagram } from './JugglingCardDiagram'
import { SiteswapLink } from './SiteswapLink'
import classes from './JugglingCardsSequence.module.css'

interface JugglingCardsSequenceProps {
  balls: number
  selected: JugglingCard[]
  onReorder: (next: JugglingCard[]) => void
  onRemove: (index: number) => void
  onClear: () => void
}

const compositionLabel = (composition: number[]) =>
  composition.length === 0 ? '∅' : `(${composition.join(', ')})`

export function JugglingCardsSequence({ balls, selected, onReorder, onRemove, onClear }: JugglingCardsSequenceProps) {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)
  const [showDetails, setShowDetails] = useState(false)

  if (selected.length === 0) {
    return (
      <Text ta="center" c="dimmed" py="xl">
        Pick cards above to build a juggling sequence.
      </Text>
    )
  }

  const closed = isClosedSequence(selected)
  const throws = closed ? siteswapFromCards(selected) : null
  const { notation, isValid } = throws ? formatThrows(throws) : { notation: '', isValid: false }
  const averageHeight = throws ? throws.flat().reduce((a, b) => a + b, 0) / throws.length : null
  const ballsMismatch = averageHeight !== null && averageHeight !== balls

  const handleDrop = (targetIndex: number) => {
    if (draggedIndex === null || draggedIndex === targetIndex) return
    const next = selected.slice()
    const [moved] = next.splice(draggedIndex, 1)
    next.splice(targetIndex, 0, moved)
    onReorder(next)
  }

  // Pointer Events (not the HTML5 drag-and-drop API) so reordering also works with touch input.
  const handlePointerDown = (index: number) => (e: ReactPointerEvent<HTMLElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    setDraggedIndex(index)
  }

  const handlePointerUp = (e: ReactPointerEvent<HTMLElement>) => {
    if (draggedIndex === null) return
    const target = document.elementFromPoint(e.clientX, e.clientY)
    const chip = target instanceof Element ? target.closest<HTMLElement>('[data-chip-index]') : null
    if (chip) {
      handleDrop(Number(chip.dataset.chipIndex))
    }
    setDraggedIndex(null)
  }

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Text fw={600}>
          Sequence <Text component="span" size="sm" c="dimmed">— drag to reorder</Text>
        </Text>
        <Button size="compact-sm" variant="light" color="red" leftSection={<TrashIcon size={14} />} onClick={onClear}>
          Clear
        </Button>
      </Group>

      <Group gap="xs">
        {selected.map((card, index) => (
          <Badge
            key={index}
            size="lg"
            variant="light"
            onPointerDown={handlePointerDown(index)}
            onPointerUp={handlePointerUp}
            className={index === draggedIndex ? `${classes.chip} ${classes.dragging}` : classes.chip}
            data-testid={`sequence-chip-${index}`}
            data-chip-index={index}
            rightSection={
              <ActionIcon
                size="xs"
                color="red"
                variant="transparent"
                onClick={() => onRemove(index)}
                aria-label={`Remove card ${index + 1}`}
              >
                <XIcon size={12} />
              </ActionIcon>
            }
          >
            C{index + 1}: {compositionLabel(card.arrival)}&rarr;{compositionLabel(card.departure)}
          </Badge>
        ))}
      </Group>

      <Group gap={0} className={classes.strip} wrap="nowrap">
        {selected.map((card, index) => (
          <JugglingCardDiagram
            key={index}
            card={card}
            size={80}
            connectPrev={index > 0}
            connectNext={index < selected.length - 1}
          />
        ))}
      </Group>

      {!closed ? (
        <Text c="dimmed" ta="center">
          Return to {compositionLabel(selected[0].arrival)} to close the loop.
        </Text>
      ) : !isValid || throws === null ? (
        <Text c="orange" ta="center">
          This card walk does not resolve to a valid siteswap.
        </Text>
      ) : (
        <Stack align="center" gap={4}>
          <SiteswapLink pattern={notation} />
          {ballsMismatch && (
            <Text size="sm" c="orange">
              The active throws only use {averageHeight} balls — some balls are parked aloft for the whole period.
            </Text>
          )}
        </Stack>
      )}

      {throws && (
        <div>
          <Button variant="subtle" size="compact-sm" onClick={() => setShowDetails((v) => !v)}>
            {showDetails ? 'Hide' : 'Show'} throws by beat
          </Button>
          {showDetails && (
            <Stack gap="xs" mt="sm">
              {selected.map((card, i) => (
                <Group key={i} justify="space-between" className={classes.beatRow}>
                  <Text size="sm" ff="monospace">
                    Beat {i + 1}: {compositionLabel(card.arrival)} &rarr; {compositionLabel(card.departure)}
                  </Text>
                  <Text size="sm" c={card.isThrow ? 'blue' : 'dimmed'}>
                    {card.isThrow ? formatThrows([throws[i]]).notation : 'no throw (0)'}
                  </Text>
                </Group>
              ))}
            </Stack>
          )}
        </div>
      )}
    </Stack>
  )
}
