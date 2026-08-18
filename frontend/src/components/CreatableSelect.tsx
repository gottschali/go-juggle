import { Combobox, InputBase, Loader, useCombobox } from '@mantine/core'
import { useState } from 'react'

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
  creating?: boolean
  size?: 'xs' | 'sm' | 'md'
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
  creating,
  size,
}: CreatableSelectProps) {
  const combobox = useCombobox({
    onDropdownClose: () => combobox.resetSelectedOption(),
  })
  const [search, setSearch] = useState('')

  const selected = data.find((o) => o.value === value)
  const trimmed = search.trim()
  const exactMatch = data.some((o) => o.label.toLowerCase() === trimmed.toLowerCase())
  const filtered = data.filter((o) => o.label.toLowerCase().includes(trimmed.toLowerCase()))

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
        <Combobox.Options mah={200} style={{ overflowY: 'auto' }}>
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
      </Combobox.Dropdown>
    </Combobox>
  )
}
