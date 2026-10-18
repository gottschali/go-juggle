import { ActionIcon, Group, TextInput, Tooltip, type TextInputProps } from '@mantine/core'
import type { ReactNode } from 'react'
import { CodeIcon, SearchIcon } from '../../icons'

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
  const input = (
    <TextInput
      size={size}
      leftSection={<SearchIcon size={size === 'xs' ? 14 : 16} />}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
      error={error}
      flex={regex ? 1 : undefined}
      {...props}
    />
  )
  if (!regex) return input
  return (
    <Group gap="xs" wrap="nowrap">
      {input}
      <Tooltip label={regex.on ? 'Regex mode (on)' : 'Regex mode (off)'}>
        <ActionIcon
          variant={regex.on ? 'filled' : 'default'}
          size={size}
          aria-label="Toggle regex mode"
          onClick={regex.onToggle}
        >
          <CodeIcon size={18} />
        </ActionIcon>
      </Tooltip>
    </Group>
  )
}
