import { Button, Combobox, Group, InputBase, Loader, Text, useCombobox } from '@mantine/core'
import { SearchIcon } from '../icons'
import { useState } from 'react'
import { matchesSearch } from '../lib/search'

interface CreatableSelectOption {
  value: string
  label: string
}

interface CreatableSelectProps {
  data: CreatableSelectOption[]
  value: string | null
  onSelect: (value: string) => void
  onCreate: (name: string) => void
  placeholder?: string
  /** The field's name for a screen reader: there is no visible label, and a placeholder is not one. */
  'aria-label': string
  creating?: boolean
  size?: 'xs' | 'sm' | 'md'
  /** Before anything is typed, offer only the first this many options (data's order). */
  initialLimit?: number
  /** Adds an "Advanced search" entry under the options. */
  onAdvancedSearch?: () => void
}

const CREATE_VALUE = '$create'

/**
 * A searchable select that offers "+ Create <text>" when the typed text
 * doesn't match an existing option, instead of Mantine's <Select>, which
 * silently clears the value on no match (Mantine has no built-in creatable
 * select as of v9 -- this is built directly on Combobox).
 */
export function CreatableSelect({
  data,
  value,
  onSelect,
  onCreate,
  placeholder,
  'aria-label': ariaLabel,
  creating,
  size,
  initialLimit,
  onAdvancedSearch,
}: CreatableSelectProps) {
  const combobox = useCombobox({
    onDropdownClose: () => combobox.resetSelectedOption(),
  })
  const [search, setSearch] = useState('')

  const selected = data.find((o) => o.value === value)
  const trimmed = search.trim()
  const exactMatch = data.some((o) => o.label.toLowerCase() === trimmed.toLowerCase())
  const matching = data.filter((o) => matchesSearch(o.label, trimmed))
  const limited = !trimmed && initialLimit !== undefined && matching.length > initialLimit
  const filtered = limited ? matching.slice(0, initialLimit) : matching

  return (
    <Combobox
      store={combobox}
      onOptionSubmit={(val) => {
        if (val === CREATE_VALUE) {
          onCreate(trimmed)
        } else {
          onSelect(val)
        }
        setSearch('')
        combobox.closeDropdown()
      }}
    >
      <Combobox.Target>
        <InputBase
          size={size}
          placeholder={placeholder}
          aria-label={ariaLabel}
          value={combobox.dropdownOpened ? search : (selected?.label ?? '')}
          onChange={(event) => {
            combobox.openDropdown()
            combobox.updateSelectedOptionIndex()
            setSearch(event.currentTarget.value)
          }}
          onClick={() => combobox.openDropdown()}
          onFocus={() => {
            combobox.openDropdown()
            setSearch('')
          }}
          onBlur={() => combobox.closeDropdown()}
          rightSection={creating ? <Loader size={16} /> : <Combobox.Chevron />}
          rightSectionPointerEvents="none"
        />
      </Combobox.Target>

      <Combobox.Dropdown>
        <Combobox.Options mah={200} style={{ overflowY: 'auto' }} aria-label={ariaLabel}>
          {filtered.map((option) => (
            <Combobox.Option value={option.value} key={option.value}>
              {option.label}
            </Combobox.Option>
          ))}
          {trimmed && !exactMatch ? (
            <Combobox.Option value={CREATE_VALUE}>+ Create &quot;{trimmed}&quot;</Combobox.Option>
          ) : null}
          {filtered.length === 0 && (!trimmed || exactMatch) ? (
            <Combobox.Empty>Nothing found</Combobox.Empty>
          ) : null}
        </Combobox.Options>
        {limited || onAdvancedSearch ? (
          <Combobox.Footer>
            <Group justify="space-between" gap="xs" wrap="nowrap">
              <Text size="xs" c="dimmed">
                {limited ? `${initialLimit} of ${matching.length}, type to search all` : null}
              </Text>
              {onAdvancedSearch ? (
                <Button
                  size="compact-xs"
                  variant="subtle"
                  leftSection={<SearchIcon size={12} />}
                  // Keep focus in the input, so the dropdown's blur doesn't eat the click.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    combobox.closeDropdown()
                    onAdvancedSearch()
                  }}
                >
                  Advanced search
                </Button>
              ) : null}
            </Group>
          </Combobox.Footer>
        ) : null}
      </Combobox.Dropdown>
    </Combobox>
  )
}
