import {
  ActionIcon,
  Alert,
  Box,
  Divider,
  Stack,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton,
} from '@mantine/core'
import { useDebouncedValue, useElementSize } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useId, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { siteswapQueries } from '../api/siteswap'
import type { RearrangeResult } from '../api/types'
import { dangerColor } from '../colors'
import { RandomIcon } from '../icons'
import { randomThrows } from '../lib/randomThrows'
import { parseVanillaThrows, throwToChar } from '../lib/siteswapNotation'
import { JugglingLoader } from './JugglingLoader'
import { SiteswapLink } from './SiteswapLink'
import { TransformResultCard } from './TransformResultCard'

/**
 * The width of one throw's column, its digit above, its arrow, its beat
 * below: CELL where there is room, down to MIN_CELL on a narrow phone.
 */
const CELL = 34
const MIN_CELL = 24
/** About the room the average takes beside the throws, its rule and gaps included. */
const AVERAGE_WIDTH = 80
const ARROWS_HEIGHT = 90
/** The room the dice takes at the field's right end. */
const DICE_WIDTH = 36

/**
 * A row of one-character throws, each centred in its column `cell` wide: a
 * monospace digit plus letter spacing makes every character exactly that
 * wide, so a field typed into lines up with the arrows as well as text does.
 */
const throwRow = (cell: number): CSSProperties => ({
  fontFamily: 'var(--mantine-font-family-monospace)',
  fontSize: Math.round((30 * cell) / CELL),
  lineHeight: '44px',
  letterSpacing: `calc(${cell}px - 1ch)`,
  paddingLeft: `calc((${cell}px - 1ch) / 2)`,
  paddingRight: 0,
  whiteSpace: 'nowrap',
})

/**
 * Throws whose average is a whole number, put in an order that juggles: the
 * throws as given, their average beside them (above, where a phone has no
 * room beside; the columns narrow too, before it scrolls), and below an arrow from each
 * throw to the beat it takes in the siteswap, which links to its page. Such
 * an order always exists (Hall's theorem, the converse of the average
 * theorem). It says why when the throws have none.
 *
 * With `onChange` the throws on top are the field to type them into, as a
 * document's embed has it; without, the page has its own field. `framed`
 * puts the diagram in a TransformResultCard, as the Transformations page frames
 * every tool's answer.
 */
export function SiteswapRearrange({
  throws,
  onChange,
  framed = false,
}: {
  throws: string
  onChange?: (throws: string) => void
  framed?: boolean
}) {
  const { t } = useTranslation()
  const typed = throws.replace(/\s+/g, '')
  const [debounced] = useDebouncedValue(typed, 250)
  const heights = parseVanillaThrows(typed)
  const sum = heights?.reduce((a, b) => a + b, 0) ?? 0
  const whole = heights !== null && heights.length > 0 && sum % heights.length === 0
  const debouncedHeights = parseVanillaThrows(debounced)
  const query = useQuery({
    ...siteswapQueries.rearrange(debounced),
    enabled:
      debouncedHeights !== null &&
      debouncedHeights.length > 0 &&
      debouncedHeights.reduce((a, b) => a + b, 0) % debouncedHeights.length === 0,
    retry: false,
  })
  // The answer for the throws on top, not for ones typed over since.
  const result =
    query.data && query.data.throws.map(throwToChar).join('') === typed.toLowerCase()
      ? query.data
      : undefined

  // As wide as the frame lets it be: the average beside the throws where
  // they fit at full size, else above them, the columns as narrow as needed.
  const { ref, width } = useElementSize()
  const columns = Math.max(typed.length, 1)
  const dice = onChange ? DICE_WIDTH : 0
  const beside = width === 0 || columns * CELL + dice + AVERAGE_WIDTH <= width
  const cell = beside
    ? CELL
    : Math.max(MIN_CELL, Math.min(CELL, Math.floor((width - dice) / columns)))
  const row = throwRow(cell)
  const average =
    heights && heights.length > 0 ? <Average heights={heights} sum={sum} beside={beside} /> : null

  if (typed === '' && !onChange) return null
  const diagram = (
    <Box ref={ref} style={{ overflowX: 'auto' }}>
      {beside ? null : (
        <Box mb="xs" style={{ display: 'flex', justifyContent: 'center' }}>
          {average}
        </Box>
      )}
      <Box
        style={{
          display: 'grid',
          gridTemplateColumns: beside ? 'auto auto' : 'auto',
          columnGap: 'var(--mantine-spacing-sm)',
          alignItems: 'end',
          width: 'fit-content',
          margin: '0 auto',
        }}
      >
        {onChange ? (
          <TextInput
            aria-label={t('siteswap.rearrange.throws')}
            value={typed}
            onChange={(e) => onChange(e.currentTarget.value.replace(/\s+/g, ''))}
            autoComplete="off"
            spellCheck={false}
            rightSection={
              <Tooltip label={t('siteswap.rearrange.randomThrows')}>
                <ActionIcon
                  aria-label={t('siteswap.rearrange.randomThrows')}
                  onClick={() => onChange(randomThrows())}
                >
                  <RandomIcon size={18} />
                </ActionIcon>
              </Tooltip>
            }
            rightSectionWidth={DICE_WIDTH}
            rightSectionPointerEvents="all"
            styles={{
              input: {
                ...row,
                height: 48,
                paddingRight: DICE_WIDTH,
                width: typed.length * cell + DICE_WIDTH,
              },
            }}
          />
        ) : (
          <Text component="div" style={row}>
            {typed}
          </Text>
        )}
        {beside ? (average ?? <span />) : null}
        {result ? (
          <>
            <RearrangeArrows result={result} cell={cell} />
            {beside ? <span /> : null}
            <SiteswapLink pattern={result.siteswap.notation}>
              <Tooltip label={t('siteswap.transform.asSiteswap')}>
                <Text component="span" display="block" style={row}>
                  {result.siteswap.notation}
                </Text>
              </Tooltip>
            </SiteswapLink>
          </>
        ) : null}
      </Box>
    </Box>
  )
  return (
    <Stack gap="sm">
      {framed ? <TransformResultCard>{diagram}</TransformResultCard> : diagram}
      {typed === '' ? null : heights === null ? (
        <Alert color={dangerColor} title={t('siteswap.rearrange.notThrows')}>
          {t('siteswap.rearrange.notThrowsHelp')}
        </Alert>
      ) : !whole ? (
        <Alert color={dangerColor} title={t('siteswap.rearrange.notWhole')}>
          {t('siteswap.rearrange.notWholeHelp')}
        </Alert>
      ) : query.isError && debounced === typed ? (
        <Alert color={dangerColor} title={t('siteswap.rearrange.failed')}>
          {query.error.message}
        </Alert>
      ) : result ? null : (
        <JugglingLoader message={t('siteswap.transform.transforming')} />
      )}
    </Stack>
  )
}

/**
 * The average of the throws, labelled above it, with the sum it comes from in
 * a tooltip; a rule before it when it stands `beside` the throws.
 */
function Average({ heights, sum, beside }: { heights: number[]; sum: number; beside: boolean }) {
  const { t } = useTranslation()
  const n = heights.length
  const average = Math.round((sum / n) * 100) / 100
  const calculation = `(${heights.join(' + ')}) / ${n} = ${sum} / ${n} ${
    sum % n === 0 ? '=' : '≈'
  } ${average}`
  return (
    <Box style={{ display: 'flex', alignItems: 'stretch', gap: 'var(--mantine-spacing-sm)' }}>
      {beside ? <Divider orientation="vertical" /> : null}
      <Stack gap={0} align="center">
        <Text size="xs" c="dimmed">
          {t('siteswap.rearrange.average')}
        </Text>
        <Tooltip
          label={calculation}
          multiline
          maw={320}
          events={{ hover: true, focus: true, touch: true }}
        >
          <UnstyledButton
            fz={30}
            fw={600}
            lh="44px"
            aria-label={`${t('siteswap.rearrange.average')} ${average}: ${calculation}`}
            style={{ cursor: 'help', fontVariantNumeric: 'tabular-nums' }}
          >
            {average}
          </UnstyledButton>
        </Tooltip>
      </Stack>
    </Box>
  )
}

/**
 * An arrow from each throw as given, in the row above, to the beat it takes
 * in the siteswap, in the row below: one CELL a throw, so the arrows meet the
 * rows' digits.
 */
function RearrangeArrows({ result, cell }: { result: RearrangeResult; cell: number }) {
  const { t } = useTranslation()
  const markerId = useId()
  const { throws, permutation } = result
  const n = throws.length
  const x = (i: number) => i * cell + cell / 2
  return (
    <svg
      width={n * cell}
      height={ARROWS_HEIGHT}
      style={{ display: 'block' }}
      role="img"
      aria-label={t('siteswap.rearrange.diagram', {
        throws: throws.map(throwToChar).join(''),
        siteswap: result.siteswap.notation,
      })}
    >
      <defs>
        <marker
          id={markerId}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--mantine-color-dimmed)" />
        </marker>
      </defs>
      <g stroke="var(--mantine-color-dimmed)" strokeWidth={1.5}>
        {permutation.map((j, i) => (
          <line
            key={j}
            x1={x(j)}
            y1={6}
            x2={x(i)}
            y2={ARROWS_HEIGHT - 6}
            markerEnd={`url(#${markerId})`}
          />
        ))}
      </g>
    </svg>
  )
}
