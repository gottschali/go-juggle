import { ActionIcon, TextInput, Tooltip, type TextInputProps } from '@mantine/core'
import type { ReactNode } from 'react'
import { CodeIcon, SearchIcon } from '../../icons'
import { useTranslation } from 'react-i18next'

interface FilterSearchProps extends Omit<
  TextInputProps,
  'value' | 'onChange' | 'error' | 'leftSection'
> {
  value: string
  onChange: (value: string) => void
  /** Shown under the input: a regular expression that doesn't compile, say. */
  error?: ReactNode
  /** Adds a regex toggle beside the input, for a search that may be a pattern. */
  regex?: { on: boolean; onToggle: () => void }
}

/**
 * The text filter every filterable view opens with: the app's search icon,
 * and optionally a toggle that reads the text as a regular expression.
 */
export function FilterSearch({ value, onChange, error, regex, size, ...props }: FilterSearchProps) {
  const { t } = useTranslation()
  return (
    <TextInput
      size={size}
      leftSection={<SearchIcon size={size === 'xs' ? 14 : 16} />}
      // The regex toggle sits inside the input, so it lines up with it
      // whether or not the input has a label or an error under it.
      rightSection={
        regex ? (
          <Tooltip
            label={
              regex.on
                ? t('ui.regexModeOn', 'Regex mode (on)')
                : t('ui.regexModeOff', 'Regex mode (off)')
            }
          >
            <ActionIcon
              variant={regex.on ? 'filled' : 'subtle'}
              size={size === 'xs' ? 'sm' : 'md'}
              aria-label={t('ui.toggleRegexMode', 'Toggle regex mode')}
              aria-pressed={regex.on}
              onClick={regex.onToggle}
            >
              <CodeIcon size={size === 'xs' ? 14 : 18} />
            </ActionIcon>
          </Tooltip>
        ) : undefined
      }
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
      error={error}
      {...props}
    />
  )
}
