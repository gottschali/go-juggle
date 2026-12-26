import { Box, Group, Popover, Stack, Text, TextInput, type TextInputProps } from '@mantine/core'
import { useMemo, useState } from 'react'
import { useDebouncedValue } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { patternApps } from '../appRegistry'
import { siteswapQueries } from '../api/siteswap'
import {
  ALL_FEATURES,
  describeFeatures,
  featuresOf,
  unsupportedFeatures,
} from '../lib/patternFeatures'
import { plainSiteswap } from '../lib/siteswapExplorer'
import { constraintIssues, type SiteswapConstraints } from '../lib/siteswapCompletions'
import { AssistedSiteswapInput } from './AssistedSiteswapInput'
import { PatternSupportMatrix } from './PatternSupportMatrix'
import { PatternValidityIcon } from './PatternValidityIcon'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'
import { withExample } from '../lib/translationText'
import { rowsOnOneLine } from '../lib/siteswapNotation'

interface Props {
  value: string
  onChange: (value: string) => void
  label?: string
  /** The registry id of the app the input belongs to: its notation is what the field takes. */
  appId?: string
  /**
   * What the field takes: its notation (the app's when not given), props,
   * heights, period and a last check. Suggestions keep to it, and a valid
   * pattern that doesn't gets a warning saying how, the same in every app.
   */
  constraints?: SiteswapConstraints
  /**
   * The keypad, notation shortcuts and suggestions, on unless false.
   * `suggestions` adds patterns of the caller's own, ahead of the worked out
   * ones, already filtered for the constraints.
   */
  assistance?: false | { suggestions?: readonly string[]; keypadInitiallyOpen?: boolean }
  /**
   * More for the text field: a description, a width, Enter to submit. An
   * `error` given here is shown in place of the field's own.
   */
  inputProps?: Omit<TextInputProps, 'value' | 'onChange'>
  /** Buttons of the caller's own, beside the validity icon: one each, 28px wide. */
  actions?: React.ReactNode[]
}

const noConstraints: SiteswapConstraints = {}

// TODO: add an option to jump to the sitewap info panel on click of the right section icon, if valid.
/** A validated siteswap field for the app tools and editors. */
export function SiteswapPatternInput({
  value,
  onChange,
  label = i18next.t('common.siteswapPattern'),
  appId,
  constraints = noConstraints,
  assistance = {},
  inputProps: more,
  actions = [],
}: Props) {
  const { t } = useTranslation()
  const [debouncedValue] = useDebouncedValue(value, 350)

  // Valid, and with nothing to hold it against: no need to ask the wasm module.
  const plain = useMemo(
    () => Object.keys(constraints).length === 0 && plainSiteswap(debouncedValue) !== null,
    [constraints, debouncedValue],
  )
  const { data } = useQuery({
    // Share the cache with SiteswapInfoPanel which uses the same key.
    ...siteswapQueries.info(debouncedValue.trim()),
    enabled: debouncedValue.trim().length > 0 && !plain,
  })

  const app = appId ? patternApps.find((candidate) => candidate.id === appId) : undefined
  const fieldSupports = constraints.supports ?? app?.pattern?.supports
  const supports = useMemo(() => fieldSupports ?? ALL_FEATURES, [fieldSupports])
  const needed = data?.valid ? featuresOf(data) : []
  const unsupported = fieldSupports ? unsupportedFeatures(needed, fieldSupports) : []
  // What the field doesn't take, the notation first: a warning in place of
  // the check, spelled out below.
  const issues = data?.valid
    ? [
        ...(unsupported.length > 0
          ? [t('siteswap.input.issueNotation', { notations: describeFeatures(unsupported) })]
          : []),
        ...constraintIssues(data, constraints),
      ]
    : []

  const [focused, setFocused] = useState(false)
  const [pointing, setPointing] = useState(false)
  const icon = plain ? (
    <PatternValidityIcon valid />
  ) : data ? (
    <PatternValidityIcon
      valid={Boolean(data.valid)}
      error={data.error}
      notations={describeFeatures(needed)}
      warnings={issues}
    />
  ) : null
  // What the field doesn't take shows over the page, above the field (the
  // suggestions open below), while it is being typed in or the icon pointed at.
  const rightSection =
    issues.length > 0 && !more?.error ? (
      <Popover opened={focused || pointing} position="top-end" withRoles={false}>
        <Popover.Target>
          <Box
            display="flex"
            onMouseEnter={() => setPointing(true)}
            onMouseLeave={() => setPointing(false)}
          >
            {icon}
          </Box>
        </Popover.Target>
        <Popover.Dropdown maw={320}>
          <Stack gap={4}>
            {issues.map((issue) => (
              <Text key={issue} size="xs">
                {issue}
              </Text>
            ))}
            {unsupported.length > 0 ? (
              <>
                <Text size="xs">{t('siteswap.input.supportedNotation')}</Text>
                <PatternSupportMatrix supports={supports} needed={needed} />
              </>
            ) : null}
          </Stack>
        </Popover.Dropdown>
      </Popover>
    ) : (
      icon
    )

  const inputProps: TextInputProps = {
    label,
    placeholder: withExample('531, 97531'),
    rightSection:
      actions.length > 0 ? (
        <Group gap={0} wrap="nowrap">
          {rightSection}
          {actions}
        </Group>
      ) : (
        rightSection
      ),
    rightSectionWidth: 32 + 28 * actions.length,
    rightSectionPointerEvents: 'all',
    ...more,
    onFocus: (event) => {
      setFocused(true)
      more?.onFocus?.(event)
    },
    onBlur: (event) => {
      setFocused(false)
      more?.onBlur?.(event)
    },
    // Pasted juggler rows keep apart as | where the field drops line breaks.
    onPaste: (event) => {
      more?.onPaste?.(event)
      const text = event.clipboardData.getData('text')
      const oneLine = rowsOnOneLine(text)
      if (event.defaultPrevented || oneLine === text) return
      event.preventDefault()
      const input = event.currentTarget
      const start = input.selectionStart ?? value.length
      const end = input.selectionEnd ?? start
      onChange(value.slice(0, start) + oneLine + value.slice(end))
      // The caret after the pasted text, as a paste of its own leaves it.
      const caret = start + oneLine.length
      requestAnimationFrame(() => input.setSelectionRange(caret, caret))
    },
  }

  const field = assistance ? (
    <AssistedSiteswapInput
      inputProps={inputProps}
      value={value}
      onChange={onChange}
      supports={supports}
      constraints={constraints}
      suggestions={assistance.suggestions}
      keypadInitiallyOpen={assistance.keypadInitiallyOpen}
    />
  ) : (
    <TextInput {...inputProps} value={value} onChange={(e) => onChange(e.currentTarget.value)} />
  )

  return field
}
