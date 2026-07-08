import { ActionIcon, Box, Popover, Tooltip } from '@mantine/core'
import { GearIcon } from '@phosphor-icons/react/dist/icons/Gear'
import { useState, type ReactNode } from 'react'
import type { ActionIconProps } from '@mantine/core'
import classes from './CornerSettingsPopover.module.css'

interface CornerSettingsPopoverProps {
  /** Tooltip and accessible label for the gear button, e.g. "Graph settings". */
  label: string
  /** Popover contents (the settings controls). */
  settings: ReactNode
  buttonSize?: ActionIconProps['size']
  /** The content the gear button floats over (revealed on hover). */
  children: ReactNode
}

/**
 * A gear button pinned to the top-right corner of its children that opens a
 * settings popover. The button fades in when hovering the wrapped content.
 */
export function CornerSettingsPopover({
  label,
  settings,
  buttonSize = 'sm',
  children,
}: CornerSettingsPopoverProps) {
  const [opened, setOpened] = useState(false)

  return (
    <Box className={classes.wrapper}>
      {children}

      <Popover
        opened={opened}
        onChange={setOpened}
        position="bottom-end"
        withArrow
        shadow="md"
      >
        <Popover.Target>
          <Tooltip label={label} disabled={opened}>
            <ActionIcon
              className={classes.settingsBtn}
              style={opened ? { opacity: 1 } : undefined}
              size={buttonSize}
              variant="subtle"
              color="gray"
              aria-label={label}
              onClick={() => setOpened((o) => !o)}
            >
              <GearIcon size={15} />
            </ActionIcon>
          </Tooltip>
        </Popover.Target>
        <Popover.Dropdown>{settings}</Popover.Dropdown>
      </Popover>
    </Box>
  )
}
