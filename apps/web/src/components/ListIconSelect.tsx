import { Group, Select, Text, type SelectProps } from '@mantine/core'
import { useUncontrolled } from '@mantine/hooks'
import { listIcons } from '../icons'
import { ListIcon } from './ListIcon'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

const digits = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']

/** "NumberCircleSeven" reads as "Number 7", anything else is split into words. */
const iconLabel = (name: string) => {
  const digit = digits.indexOf(name.replace(/^NumberCircle/, ''))
  if (name.startsWith('NumberCircle') && digit >= 0)
    return i18next.t('list.numberDigit', 'Number {{digit}}', { digit })
  return name.replace(/([a-z])([A-Z])/g, '$1 $2')
}

const iconOptions = Object.keys(listIcons).map((name) => ({ value: name, label: iconLabel(name) }))

type ListIconSelectProps = Omit<
  SelectProps,
  'data' | 'value' | 'defaultValue' | 'onChange' | 'leftSection' | 'renderOption'
> & {
  value?: string | null
  defaultValue?: string | null
  onChange?: (value: string | null) => void
}

/**
 * Picks one of the app's list icons, each option drawn with its icon.
 * Controlled or not, so `form.getInputProps` works on it: the chosen icon
 * is tracked here too, to draw it in the input.
 */
export function ListIconSelect({ value, defaultValue, onChange, ...props }: ListIconSelectProps) {
  const { t } = useTranslation()
  const [current, setCurrent] = useUncontrolled({
    value,
    defaultValue,
    finalValue: null,
    onChange,
  })
  return (
    <Select
      label={t('shared.icon', 'Icon')}
      data={iconOptions}
      value={current}
      onChange={setCurrent}
      leftSection={<ListIcon name={current} size={16} />}
      renderOption={({ option, checked }) => (
        <Group gap="xs" wrap="nowrap">
          <ListIcon name={option.value} size={16} />
          <Text size="sm" fw={checked ? 600 : undefined}>
            {option.label}
          </Text>
        </Group>
      )}
      allowDeselect={false}
      {...props}
    />
  )
}
