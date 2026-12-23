import { Alert, Box, Divider, Stack, Text, TextInput, Tooltip, UnstyledButton } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useId, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { siteswapQueries } from '../api/siteswap'
import type { RearrangeResult } from '../api/types'
import { dangerColor } from '../colors'
import { parseVanillaThrows, throwToChar } from '../lib/siteswapNotation'
import { JugglingLoader } from './JugglingLoader'
import { SiteswapLink } from './SiteswapLink'

/** The width of one throw's column: its digit above, its arrow, its beat below. */
const CELL = 34
const ARROWS_HEIGHT = 90

/**
 * A row of one-character throws, each centred in its CELL: a monospace digit
 * plus letter spacing makes every character exactly CELL wide, so a field
 * typed into lines up with the arrows as well as text does.
 */
const throwRow: CSSProperties = {
  fontFamily: 'var(--mantine-font-family-monospace)',
  fontSize: 30,
  lineHeight: '44px',
  letterSpacing: `calc(${CELL}px - 1ch)`,
  paddingLeft: `calc((${CELL}px - 1ch) / 2)`,
  paddingRight: 0,
  whiteSpace: 'nowrap',
}

/**
 * The field for the throws SiteswapRearrange orders, on a page that places
 * it apart: one throw a beat, spaced apart so that each digit reads as a
 * throw of its own.
 */
export function RearrangeThrowsInput({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const { t } = useTranslation()
  return (
    <TextInput
      label={t('siteswap.rearrange.throws')}
      value={value}
      onChange={(e) => onChange(e.currentTarget.value)}
      size="lg"
      autoComplete="off"
      spellCheck={false}
      styles={{ input: { letterSpacing: '0.35em', fontVariantNumeric: 'tabular-nums' } }}
    />
  )
}

/**
 * Throws whose average is a whole number, put in an order that juggles: the
 * throws as given, their average beside them, and below an arrow from each
 * throw to the beat it takes in the siteswap, which links to its page. Such
 * an order always exists (Hall's theorem, the converse of the average
 * theorem). It says why when the throws have none.
 *
 * With `onChange` the throws on top are the field to type them into, as a
 * document's embed has it; without, a page places RearrangeThrowsInput apart.
 */
export function SiteswapRearrange({
  throws,
  onChange,
}: {
  throws: string
  onChange?: (throws: string) => void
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

  if (typed === '' && !onChange) return null
  return (
    <Stack gap="sm">
      <Box style={{ overflowX: 'auto' }}>
        <Box
          style={{
            display: 'grid',
            gridTemplateColumns: 'auto auto',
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
              styles={{
                input: { ...throwRow, height: 48, width: typed.length * CELL + CELL / 2 },
              }}
            />
          ) : (
            <Text component="div" style={throwRow}>
              {typed}
            </Text>
          )}
          {heights && heights.length > 0 ? <Average heights={heights} sum={sum} /> : <span />}
          {result ? (
            <>
              <RearrangeArrows result={result} />
              <span />
              <SiteswapLink pattern={result.siteswap.notation}>
                <Tooltip label={t('siteswap.transform.asSiteswap')}>
                  <Text component="span" display="block" style={throwRow}>
                    {result.siteswap.notation}
                  </Text>
                </Tooltip>
              </SiteswapLink>
            </>
          ) : null}
        </Box>
      </Box>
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
 * a tooltip.
 */
function Average({ heights, sum }: { heights: number[]; sum: number }) {
  const { t } = useTranslation()
  const n = heights.length
  const average = Math.round((sum / n) * 100) / 100
  const calculation = `(${heights.join(' + ')}) / ${n} = ${sum} / ${n} ${
    sum % n === 0 ? '=' : '≈'
  } ${average}`
  return (
    <Box style={{ display: 'flex', alignItems: 'stretch', gap: 'var(--mantine-spacing-sm)' }}>
      <Divider orientation="vertical" />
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
function RearrangeArrows({ result }: { result: RearrangeResult }) {
  const { t } = useTranslation()
  const markerId = useId()
  const { throws, permutation } = result
  const n = throws.length
  const x = (i: number) => i * CELL + CELL / 2
  return (
    <svg
      width={n * CELL}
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
