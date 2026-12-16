import {
  ActionIcon,
  Button,
  Combobox,
  Group,
  InputBase,
  Loader,
  Text,
  Tooltip,
  useCombobox,
} from '@mantine/core'
import { useIsMobile } from '../hooks/useIsMobile'
import { SearchIcon } from '../icons'
import { useState } from 'react'
import { matchesSearch } from '../lib/search'
import { useTranslation } from 'react-i18next'

interface CreatableSelectOption {
  value: string
  label: string
}

interface CreatableSelectProps {
  data: CreatableSelectOption[]
  value: string | null
  /** Display a selection that is outside the local options. */
  selectedLabel?: string
  onSelect: (value: string) => void
  onCreate?: (name: string) => void
  placeholder?: string
  /** The field's name for a screen reader: there is no visible label, and a placeholder is not one. */
  'aria-label': string
  creating?: boolean
  size?: 'xs' | 'sm' | 'md'
  /** Before anything is typed, offer only the first this many options (data's order). */
  initialLimit?: number
  /** Adds an advanced search button in the input: "Advanced" with an icon, only the icon on a phone. */
  onAdvancedSearch?: () => void
  /** Offers a wider search when there is no exact local match. */
  onCommunitySearch?: (search: string) => void
}

const CREATE_VALUE = '$create'
const COMMUNITY_VALUE = '$community'

/**
 * A searchable select that offers "+ Create <text>" when the typed text
 * doesn't match an existing option, instead of Mantine's <Select>, which
 * silently clears the value on no match (Mantine has no built-in creatable
 * select as of v9 -- this is built directly on Combobox).
 */
export function CreatableSelect({
  data,
  value,
  selectedLabel,
  onSelect,
  onCreate,
  placeholder,
  'aria-label': ariaLabel,
  creating,
  size,
  initialLimit,
  onAdvancedSearch,
  onCommunitySearch,
}: CreatableSelectProps) {
  const { t } = useTranslation()
  const combobox = useCombobox({
    onDropdownClose: () => combobox.resetSelectedOption(),
  })
  const [search, setSearch] = useState('')
  const mobile = useIsMobile()
  // The advanced search button, as an icon on a phone and with its word elsewhere.
  const advanced = {
    'aria-label': 'Advanced search',
    // Keep focus in the input, so the dropdown's blur doesn't eat the click.
    onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault(),
    onClick: () => {
      combobox.closeDropdown()
      onAdvancedSearch?.()
    },
  }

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
        if (val === COMMUNITY_VALUE) {
          onCommunitySearch?.(trimmed)
        } else if (val === CREATE_VALUE) {
          onCreate?.(trimmed)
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
          value={combobox.dropdownOpened ? search : (selected?.label ?? selectedLabel ?? '')}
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
          rightSection={
            creating ? (
              <Loader size={16} />
            ) : onAdvancedSearch ? (
              <Group gap={2} wrap="nowrap">
                {mobile ? (
                  <Tooltip label={t('ui.advancedSearch', 'Advanced search')}>
                    <ActionIcon size="sm" {...advanced}>
                      <SearchIcon size={14} />
                    </ActionIcon>
                  </Tooltip>
                ) : (
                  <Button
                    size="compact-xs"
                    variant="subtle"
                    leftSection={<SearchIcon size={12} />}
                    {...advanced}
                  >
                    {t('shared.advanced', 'Advanced')}
                  </Button>
                )}
                <Combobox.Chevron onClick={() => combobox.openDropdown()} />
              </Group>
            ) : (
              <Combobox.Chevron />
            )
          }
          rightSectionWidth={onAdvancedSearch && !creating ? (mobile ? 56 : 112) : undefined}
          rightSectionPointerEvents={onAdvancedSearch && !creating ? 'all' : 'none'}
        />
      </Combobox.Target>

      <Combobox.Dropdown>
        <Combobox.Options mah={200} style={{ overflowY: 'auto' }} aria-label={ariaLabel}>
          {filtered.map((option) => (
            <Combobox.Option value={option.value} key={option.value}>
              {option.label}
            </Combobox.Option>
          ))}
          {!exactMatch && onCommunitySearch ? (
            <Combobox.Option value={COMMUNITY_VALUE}>
              {t('ui.searchCommunity', 'Search community')}
            </Combobox.Option>
          ) : null}
          {trimmed && !exactMatch && onCreate ? (
            <Combobox.Option value={CREATE_VALUE}>
              {t('shared.createTrimmed', '+ Create "{{trimmed}}"', { trimmed })}
            </Combobox.Option>
          ) : null}
          {filtered.length === 0 && !onCommunitySearch && (!trimmed || exactMatch || !onCreate) ? (
            <Combobox.Empty>{t('shared.nothingFound', 'Nothing found')}</Combobox.Empty>
          ) : null}
        </Combobox.Options>
        {limited ? (
          <Combobox.Footer>
            <Text size="xs" c="dimmed">
              {t(
                'ui.initialLimitOfLengthTypeToSearchAll',
                '{{initialLimit}} of {{length}}, type to search all',
                { initialLimit, length: matching.length },
              )}
            </Text>
          </Combobox.Footer>
        ) : null}
      </Combobox.Dropdown>
    </Combobox>
  )
}
