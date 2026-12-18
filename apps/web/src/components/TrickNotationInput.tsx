import { ActionIcon, Anchor, Group, Input, Stack, Text, TextInput, Tooltip } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { siteswapQueries } from '../api/siteswap'
import { AddIcon, JugglerRowsIcon, PlainTextIcon, RemoveIcon } from '../icons'
import { jugglerLetter } from '../lib/passTable'
import { describeFeatures, featuresOf } from '../lib/patternFeatures'
import { withExample } from '../lib/translationText'
import { PatternValidityIcon } from './PatternValidityIcon'
import { SiteswapPatternInput } from './SiteswapPatternInput'

/** Juggler rows as the text field holds them: `3B 3 3 | 3A 3 3`, a row per juggler. */
const splitRows = (value: string) => value.split(/\s*\|\s*|\r?\n/).map((row) => row.trim())

/** Whether text is written in juggler rows rather than another notation (ADR 0013). */
const isRowsText = (value: string) =>
  !/[<({[]/.test(value) && (/[|\n]/.test(value) || /(^|\s)([0-9]+|[a-o])[A-J](\s|$)/.test(value))

/**
 * A trick's notation: the siteswap field, or, for a passing pattern its
 * jugglers throw together, an input per juggler holding their row (3B 3 3),
 * which the field can't show side by side. Both write the same text, rows
 * joined by `|`; which one shows is chosen when the form opens and by the
 * switch beside the field's icons, never while typing.
 */
export function TrickNotationInput({
  value,
  onChange,
  error,
}: {
  value: string
  onChange: (value: string) => void
  error?: React.ReactNode
}) {
  const { t } = useTranslation()
  const [debounced] = useDebouncedValue(value.trim(), 350)
  const { data: info } = useQuery({
    ...siteswapQueries.info(debounced),
    enabled: Boolean(debounced),
  })
  // The rows the pattern has, as text: typed so, or worked out for <|>.
  const rowsText = isRowsText(value)
    ? splitRows(value)
    : info?.valid && info.rows && debounced === value.trim()
      ? info.rows.map((row) => row.join(' '))
      : null
  // Rows when the form opens on a pattern that has them; after that, only
  // the switch changes it.
  const [mode, setMode] = useState<'rows' | 'text' | null>(() =>
    value.trim() === '' ? 'text' : isRowsText(value) ? 'rows' : null,
  )
  const shown = mode ?? (info ? (rowsText ? 'rows' : 'text') : null)
  if (mode === null && shown !== null) setMode(shown)
  const [typed, setTyped] = useState<string[] | null>(null)

  const label = t('common.notation')
  /** The switch between the field and the rows, an icon beside the field's own. */
  const toggle = (to: 'rows' | 'text') => {
    const name =
      to === 'rows' ? t('siteswap.rowsInput.editAsRows') : t('siteswap.rowsInput.editAsText')
    return (
      <Tooltip key="toggle" label={name}>
        <ActionIcon size="lg" aria-label={name} onClick={() => setMode(to)}>
          {to === 'rows' ? <JugglerRowsIcon size={16} /> : <PlainTextIcon size={16} />}
        </ActionIcon>
      </Tooltip>
    )
  }
  if (shown !== 'rows' || !rowsText) {
    return (
      <SiteswapPatternInput
        label={label}
        value={value}
        onChange={onChange}
        inputProps={{ placeholder: withExample('531'), error }}
        actions={rowsText ? [toggle('rows')] : []}
      />
    )
  }

  // The rows as typed, spaces at their ends included, while the text is
  // what they join to; read afresh when it changes from outside.
  const rows = typed && typed.join(' | ') === value ? typed : rowsText
  const write = (next: string[]) => {
    setTyped(next)
    onChange(next.join(' | '))
  }
  return (
    <Input.Wrapper label={label} error={error}>
      <Stack gap={4}>
        {rows.map((row, j) => (
          <Group key={j} gap={6} wrap="nowrap">
            <Text size="sm" c="dimmed" ff="monospace" w="1.5ch" aria-hidden>
              {jugglerLetter(j)}
            </Text>
            <TextInput
              flex={1}
              value={row}
              aria-label={t('siteswap.rowsInput.juggler', { juggler: jugglerLetter(j) })}
              styles={{ input: { fontFamily: 'var(--mantine-font-family-monospace)' } }}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(event) =>
                write(rows.map((r, i) => (i === j ? event.currentTarget.value : r)))
              }
              rightSectionWidth={j === 0 ? 64 : undefined}
              rightSectionPointerEvents="all"
              rightSection={
                j === 0 ? (
                  <Group gap={0} wrap="nowrap">
                    {info && debounced === value.trim() ? (
                      <PatternValidityIcon
                        valid={Boolean(info.valid)}
                        error={info.error}
                        notations={describeFeatures(info.valid ? featuresOf(info) : [])}
                      />
                    ) : null}
                    {toggle('text')}
                  </Group>
                ) : null
              }
            />
            {rows.length > 2 ? (
              <Tooltip label={t('siteswap.rowsInput.removeJuggler', { juggler: jugglerLetter(j) })}>
                <ActionIcon
                  aria-label={t('siteswap.rowsInput.removeJuggler', {
                    juggler: jugglerLetter(j),
                  })}
                  onClick={() => write(rows.filter((_, i) => i !== j))}
                >
                  <RemoveIcon size={14} />
                </ActionIcon>
              </Tooltip>
            ) : null}
          </Group>
        ))}
        {rows.length < 10 ? (
          <Anchor component="button" type="button" size="xs" onClick={() => write([...rows, ''])}>
            <Group gap={4} wrap="nowrap">
              <AddIcon size={12} />
              {t('siteswap.rowsInput.addJuggler')}
            </Group>
          </Anchor>
        ) : null}
      </Stack>
    </Input.Wrapper>
  )
}
