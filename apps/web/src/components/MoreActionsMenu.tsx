import { ActionIcon, Menu, Tooltip } from '@mantine/core'
import type { ReactNode } from 'react'
import { MoreIcon } from '../icons'

/**
 * The three-dots menu every record's secondary actions sit behind: a button
 * with a tooltip and a name for a screen reader, and `Menu.Item`s as children
 * (a destructive one last, with `dangerMenuItemProps`). `label` names what the
 * menu is for ("441"), which tells the buttons of a list of rows apart.
 */
export function MoreActionsMenu({
  label,
  compact = false,
  children,
}: {
  label?: string
  /** Small, for a row in a list; the default is for a page header. */
  compact?: boolean
  children: ReactNode
}) {
  return (
    <Menu position="bottom-end" withinPortal>
      <Tooltip label="More actions">
        <Menu.Target>
          <ActionIcon
            size={compact ? 'sm' : undefined}
            aria-label={label ? `More actions for ${label}` : 'More actions'}
          >
            <MoreIcon size={compact ? 14 : 16} />
          </ActionIcon>
        </Menu.Target>
      </Tooltip>
      <Menu.Dropdown>{children}</Menu.Dropdown>
    </Menu>
  )
}
