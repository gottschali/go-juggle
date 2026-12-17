import { SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core'
import { useState } from 'react'
import { groupByArrival, type JugglingCard } from '../lib/jugglingCards'
import { JugglingCardDiagram } from './JugglingCardDiagram'
import classes from './JugglingCardsPalette.module.css'
import { validTextColor } from '../colors'
import { useTranslation } from 'react-i18next'

interface JugglingCardsPaletteProps {
  cards: JugglingCard[]
  currentState: number[] | null
  startState: number[] | null
  onSelect: (card: JugglingCard) => void
}

const compositionKey = (composition: number[]) => composition.join(',')
const compositionLabel = (composition: number[]) =>
  composition.length === 0 ? '∅' : `(${composition.join(', ')})`

/** The grid of selectable cards, grouped by arrival state. */
export function JugglingCardsPalette({
  cards,
  currentState,
  startState,
  onSelect,
}: JugglingCardsPaletteProps) {
  const { t } = useTranslation()
  const [showOtherStates, setShowOtherStates] = useState(false)
  const groups = groupByArrival(cards)
  const inProgress = currentState !== null

  const compatible: [string, JugglingCard[]][] = []
  const others: [string, JugglingCard[]][] = []
  for (const entry of groups) {
    const isCompatible = !inProgress || entry[0] === compositionKey(currentState)
    ;(isCompatible ? compatible : others).push(entry)
  }

  return (
    <Stack gap="lg">
      <Stack gap="lg">
        {compatible.map(([key, groupCards]) => (
          <CardGroup
            key={key}
            arrival={groupCards[0].arrival}
            cards={groupCards}
            startState={startState}
            onSelect={onSelect}
            showLabel={groups.size > 1}
          />
        ))}
      </Stack>

      {inProgress && others.length > 0 && (
        <div>
          <UnstyledButton onClick={() => setShowOtherStates((v) => !v)} className={classes.toggle}>
            {showOtherStates ? t('jugglingCards.hide', 'Hide') : t('shared.show', 'Show')}{' '}
            {t('shared.countOtherStartingStatesStartANewPattern', {
              defaultValue_one: '{{count}} other starting state (start a new pattern)',
              defaultValue_other: '{{count}} other starting states (start a new pattern)',
              count: others.length,
            })}
          </UnstyledButton>
          {showOtherStates && (
            <Stack gap="lg" mt="sm" opacity={0.5}>
              {others.map(([key, groupCards]) => (
                <CardGroup
                  key={key}
                  arrival={groupCards[0].arrival}
                  cards={groupCards}
                  startState={startState}
                  onSelect={onSelect}
                  showLabel
                  disabled
                />
              ))}
            </Stack>
          )}
        </div>
      )}
    </Stack>
  )
}

function CardGroup({
  arrival,
  cards,
  startState,
  onSelect,
  showLabel,
  disabled,
}: {
  arrival: number[]
  cards: JugglingCard[]
  startState: number[] | null
  onSelect: (card: JugglingCard) => void
  showLabel: boolean
  disabled?: boolean
}) {
  const { t } = useTranslation()
  return (
    <div>
      {showLabel && (
        <Text size="xs" c="dimmed" mb={4}>
          {t('jugglingCards.fromState', 'from state')}{' '}
          <Text component="span" fw={600}>
            {compositionLabel(arrival)}
          </Text>
        </Text>
      )}
      <SimpleGrid cols={{ base: 3, sm: 5, md: 7, lg: 9 }} spacing="xs">
        {cards.map((card, i) => (
          <CardCell
            key={i}
            card={card}
            startState={startState}
            onSelect={onSelect}
            disabled={disabled}
          />
        ))}
      </SimpleGrid>
    </div>
  )
}

function CardCell({
  card,
  startState,
  onSelect,
  disabled,
}: {
  card: JugglingCard
  startState: number[] | null
  onSelect: (card: JugglingCard) => void
  disabled?: boolean
}) {
  const closesLoop =
    startState !== null && compositionKey(card.departure) === compositionKey(startState)
  return (
    <UnstyledButton
      component="button"
      onClick={() => onSelect(card)}
      className={classes.cell}
      disabled={disabled}
    >
      <JugglingCardDiagram card={card} />
      <Text
        ta="center"
        size="xs"
        c={closesLoop ? validTextColor : 'dimmed'}
        fw={closesLoop ? 600 : 400}
      >
        {closesLoop
          ? `✓ ${compositionLabel(card.departure)}`
          : `→ ${compositionLabel(card.departure)}`}
      </Text>
    </UnstyledButton>
  )
}
