import {
  ActionIcon,
  Center,
  Chip,
  Group,
  Menu,
  SegmentedControl,
  Select,
  Text,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core'
import { useState } from 'react'
import { usePickerSize } from '../hooks/usePickerSize'
import { useMyProps } from '../hooks/useMyProps'
import { usePropUsage } from '../hooks/usePropUsage'
import { AnyPropIcon, MoreIcon } from '../icons'
import { propIcons } from '../iconSets'
import { propKinds, propLabels, rankProps, shownProps, type PropKind } from '../lib/props'
import { useTranslation } from 'react-i18next'
import { noun } from '../lib/noun'

/**
 * Picks the prop a trick is juggled with, or none for anything: a
 * clearable select for a form, where PropPicker is for picking as you log.
 */
export function PropSelect({
  value,
  onChange,
  label,
  placeholder,
  size,
}: {
  value: PropKind | null
  onChange: (kind: PropKind | null) => void
  /** The field's label; null for none, in a row that says what it is. */
  label?: string | null
  /** What no prop means here; by default, any prop. */
  placeholder?: string
  /** As the inputs beside it. */
  size?: 'xs' | 'sm'
}) {
  const { t } = useTranslation()
  const ValueIcon = value ? propIcons[value] : null
  const name = label === undefined ? t('tricks.detail.juggledWith') : label
  return (
    <Select
      label={name}
      aria-label={name ?? t('tricks.detail.juggledWith')}
      placeholder={
        placeholder ?? (name === null ? t('practice.bar.anyProp') : t('tricks.detail.anyProp'))
      }
      clearable
      size={size}
      w={170}
      value={value}
      onChange={(v) => onChange(v as PropKind | null)}
      leftSection={
        ValueIcon ? <ValueIcon size={16} aria-hidden /> : <AnyPropIcon size={16} aria-hidden />
      }
      data={propKinds.map((kind) => ({ value: kind, label: propLabels[kind] }))}
      renderOption={({ option }) => {
        const OptionIcon = propIcons[option.value as PropKind]
        return (
          <Group gap="xs" wrap="nowrap">
            <OptionIcon size={16} aria-hidden />
            {option.label}
          </Group>
        )
      }}
    />
  )
}

/** A log's prop as a dimmed icon, named by its tooltip, beside the log's value. */
export function PropMark({ prop }: { prop: PropKind }) {
  const PropIcon = propIcons[prop]
  return (
    <Tooltip label={propLabels[prop]}>
      <Text
        component="span"
        display="inline-flex"
        c="dimmed"
        role="img"
        aria-label={propLabels[prop]}
        style={{ flexShrink: 0 }}
      >
        <PropIcon size={14} />
      </Text>
    </Tooltip>
  )
}

/** How many props are offered up front; the rest are behind the overflow menu. */
const SLOTS = 2

/**
 * Picks a juggling prop: the juggler's own props (their profile), then the
 * ones this browser picks most, up front as icons (balls and clubs to
 * start with), the rest in an overflow menu. A
 * prop picked from the menu takes the last place up front, pushing that
 * one into the menu. Every pick is counted (`usePropUsage`); the order is
 * worked out as the picker mounts, so nothing moves under the finger.
 * `null` is no prop picked yet.
 */
export function PropPicker({
  value,
  onChange,
}: {
  value: PropKind | null
  onChange: (kind: PropKind) => void
}) {
  const { t } = useTranslation()
  const [usage, record] = usePropUsage()
  const mine = useMyProps()
  const [ranked] = useState(() => rankProps(usage, mine))
  const [shown, setShown] = useState(() => shownProps(ranked, SLOTS, value))
  const size = usePickerSize()
  const iconSize = size === 'md' ? 24 : 20

  // A value set from outside (a form reset, a log being edited) shows too.
  const visible = shownProps(shown, SLOTS, value)
  const overflow = ranked.filter((kind) => !visible.includes(kind))

  const pick = (kind: PropKind) => {
    if (kind === value) return
    record(kind)
    onChange(kind)
  }

  return (
    <Group gap={2} wrap="nowrap">
      <SegmentedControl
        size={size}
        aria-label={noun('prop', 1, 'title')}
        value={value ?? ''}
        onChange={(kind) => pick(kind as PropKind)}
        data={visible.map((kind) => {
          const PropIcon = propIcons[kind]
          return {
            value: kind,
            label: (
              <Tooltip label={propLabels[kind]}>
                <Center>
                  <PropIcon size={iconSize} aria-hidden />
                  <VisuallyHidden>{propLabels[kind]}</VisuallyHidden>
                </Center>
              </Tooltip>
            ),
          }
        })}
      />
      <Menu position="bottom-end">
        <Tooltip label={t('animator.props')}>
          <Menu.Target>
            <ActionIcon
              c="dimmed"
              size={`input-${size}`}
              w={iconSize}
              miw={iconSize}
              aria-label={t('animator.props')}
            >
              <MoreIcon size={iconSize} />
            </ActionIcon>
          </Menu.Target>
        </Tooltip>
        <Menu.Dropdown>
          {overflow.map((kind) => {
            const PropIcon = propIcons[kind]
            return (
              <Menu.Item
                key={kind}
                leftSection={<PropIcon size={iconSize} aria-hidden />}
                onClick={() => {
                  setShown(shownProps(visible, SLOTS, kind))
                  pick(kind)
                }}
              >
                {propLabels[kind]}
              </Menu.Item>
            )
          })}
        </Menu.Dropdown>
      </Menu>
    </Group>
  )
}

/**
 * Several props, as chips with their icons: a filter's props, or the props
 * a juggler juggles. The value keeps the order they were picked in.
 */
export function PropKindChips({
  label,
  description,
  value,
  onChange,
}: {
  label: string
  /** What the choice does, under the chips. */
  description?: string
  value: PropKind[]
  onChange: (value: PropKind[]) => void
}) {
  return (
    <div>
      <Text size="sm" fw={600} mb={4} lh={1.3}>
        {label}
      </Text>
      <Chip.Group multiple value={value} onChange={(kinds) => onChange(kinds as PropKind[])}>
        <Group gap={6}>
          {propKinds.map((kind) => {
            const Icon = propIcons[kind]
            return (
              <Chip key={kind} value={kind} size="xs">
                <Group component="span" gap={4} wrap="nowrap">
                  <Icon size={12} aria-hidden />
                  {propLabels[kind]}
                </Group>
              </Chip>
            )
          })}
        </Group>
      </Chip.Group>
      {description ? (
        <Text size="xs" c="dimmed" mt={4}>
          {description}
        </Text>
      ) : null}
    </div>
  )
}
