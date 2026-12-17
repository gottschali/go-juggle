import {
  ActionIcon,
  Center,
  Group,
  Menu,
  SegmentedControl,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core'
import { useState } from 'react'
import { useIsMobile } from '../hooks/useIsMobile'
import { usePropUsage } from '../hooks/usePropUsage'
import { MoreIcon, propIcons } from '../icons'
import { propLabels, rankProps, shownProps, type PropKind } from '../lib/props'
import { useTranslation } from 'react-i18next'
import { noun } from '../lib/noun'

/** How many props are offered up front; the rest are behind the overflow menu. */
const SLOTS = 2

/**
 * Picks a juggling prop: the props this browser picks most, up front as
 * icons (balls and clubs to start with), the rest in an overflow menu. A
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
  const [ranked] = useState(() => rankProps(usage))
  const [shown, setShown] = useState(() => shownProps(ranked, SLOTS, value))
  const mobile = useIsMobile()
  const size = mobile ? 'md' : 'sm'
  const iconSize = mobile ? 24 : 20

  // A value set from outside (a form reset, a log being edited) shows too.
  const visible = shownProps(shown, SLOTS, value)
  const overflow = ranked.filter((kind) => !visible.includes(kind))

  const pick = (kind: PropKind) => {
    if (kind === value) return
    record(kind)
    onChange(kind)
  }

  return (
    <Group gap="xs" wrap="nowrap">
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
            <ActionIcon size={`input-${size}`} aria-label={t('animator.props')}>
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
