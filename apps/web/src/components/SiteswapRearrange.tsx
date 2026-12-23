import { Alert, Group, Paper, Stack, Text, TextInput, Tooltip, UnstyledButton } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { siteswapQueries } from '../api/siteswap'
import type { RearrangeResult } from '../api/types'
import { dangerColor } from '../colors'
import { parseVanillaThrows, throwToChar } from '../lib/siteswapNotation'
import { JugglingLoader } from './JugglingLoader'
import { SiteswapLink } from './SiteswapLink'

/**
 * The field for the throws SiteswapRearrange orders: one throw a beat, spaced
 * apart so that each digit reads as a throw of its own.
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
 * Throws whose average is a whole number, put in an order that juggles: their
 * average, then the throws as given above the siteswap, an arrow from each
 * throw to the beat it takes. Such an order always exists (Hall's theorem, the
 * converse of the average theorem). It says why when the throws have none.
 * The field is RearrangeThrowsInput, kept apart so a page can place it.
 */
export function SiteswapRearrange({ throws }: { throws: string }) {
  const { t } = useTranslation()
  const [debounced] = useDebouncedValue(throws.trim(), 250)
  const heights = parseVanillaThrows(debounced)
  const sum = heights?.reduce((a, b) => a + b, 0) ?? 0
  const whole = heights !== null && sum % heights.length === 0
  const query = useQuery({
    ...siteswapQueries.rearrange(debounced),
    enabled: whole,
    retry: false,
  })

  if (debounced === '') return null
  if (heights === null) {
    return (
      <Alert color={dangerColor} title={t('siteswap.rearrange.notThrows')}>
        {t('siteswap.rearrange.notThrowsHelp')}
      </Alert>
    )
  }
  return (
    <Stack gap="md">
      <Average heights={heights} sum={sum} />
      {!whole ? (
        <Alert color={dangerColor} title={t('siteswap.rearrange.notWhole')}>
          {t('siteswap.rearrange.notWholeHelp')}
        </Alert>
      ) : query.isError ? (
        <Alert color={dangerColor} title={t('siteswap.rearrange.failed')}>
          {query.error.message}
        </Alert>
      ) : query.data ? (
        <Paper p="sm">
          <Stack gap="xs">
            <RearrangeArrows result={query.data} />
            <Group justify="space-between" wrap="wrap" gap="xs">
              <Text size="sm">{t('siteswap.transform.asSiteswap')}</Text>
              <SiteswapLink pattern={query.data.siteswap.notation} />
            </Group>
          </Stack>
        </Paper>
      ) : (
        <JugglingLoader message={t('siteswap.transform.transforming')} />
      )}
    </Stack>
  )
}

/** The average of the throws, with the sum it comes from in a tooltip. */
function Average({ heights, sum }: { heights: number[]; sum: number }) {
  const { t } = useTranslation()
  const n = heights.length
  const average = Math.round((sum / n) * 100) / 100
  const calculation = `(${heights.join(' + ')}) / ${n} = ${sum} / ${n} ${
    sum % n === 0 ? '=' : '≈'
  } ${average}`
  return (
    <Group gap="sm" align="baseline">
      <Text size="lg">{t('siteswap.rearrange.average')}</Text>
      <Tooltip
        label={calculation}
        multiline
        maw={320}
        events={{ hover: true, focus: true, touch: true }}
      >
        <UnstyledButton
          fz={32}
          fw={600}
          aria-label={`${t('siteswap.rearrange.average')} ${average}: ${calculation}`}
          style={{ cursor: 'help', fontVariantNumeric: 'tabular-nums' }}
        >
          {average}
        </UnstyledButton>
      </Tooltip>
    </Group>
  )
}

const CELL = 40
const HEIGHT = 170

/**
 * The throws as given, the siteswap below them, and an arrow from each throw
 * to the beat it takes. Drawn in one scalable SVG, so a long sequence shrinks
 * to fit a phone rather than wrapping.
 */
function RearrangeArrows({ result }: { result: RearrangeResult }) {
  const { t } = useTranslation()
  const markerId = useId()
  const { throws, permutation } = result
  const n = throws.length
  const x = (i: number) => i * CELL + CELL / 2
  return (
    <svg
      viewBox={`0 0 ${n * CELL} ${HEIGHT}`}
      width="100%"
      style={{ maxWidth: n * CELL * 1.25, display: 'block', margin: '0 auto' }}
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
      <g fontSize={30} textAnchor="middle" fill="currentColor">
        {throws.map((h, j) => (
          <text key={`in-${j}`} x={x(j)} y={32}>
            {throwToChar(h)}
          </text>
        ))}
        {permutation.map((j, i) => (
          <text key={`out-${i}`} x={x(i)} y={HEIGHT - 8}>
            {throwToChar(throws[j])}
          </text>
        ))}
      </g>
      <g stroke="var(--mantine-color-dimmed)" strokeWidth={1.5}>
        {permutation.map((j, i) => (
          <line
            key={j}
            x1={x(j)}
            y1={46}
            x2={x(i)}
            y2={HEIGHT - 44}
            markerEnd={`url(#${markerId})`}
          />
        ))}
      </g>
    </svg>
  )
}
