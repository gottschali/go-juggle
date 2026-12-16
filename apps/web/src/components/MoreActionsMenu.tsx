import { ActionIcon, Menu, Tooltip } from '@mantine/core'
import type { ReactNode } from 'react'
import { MoreIcon } from '../icons'
import { useTranslation } from 'react-i18next'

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
  const { t } = useTranslation()
  return (
    <Menu position="bottom-end" withinPortal>
      <Tooltip label={t('shared.moreActions', 'More actions')}>
        <Menu.Target>
          <ActionIcon
            size={compact ? 'sm' : undefined}
            aria-label={
              label
                ? t('ui.moreActionsForLabel', 'More actions for {{label}}', { label })
                : t('shared.moreActions', 'More actions')
            }
          >
            <MoreIcon size={compact ? 14 : 16} />
          </ActionIcon>
        </Menu.Target>
      </Tooltip>
      <Menu.Dropdown>{children}</Menu.Dropdown>
    </Menu>
  )
}
