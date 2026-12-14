import { Badge, Box, Tooltip, UnstyledButton } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import type { ReactNode } from 'react'
import { ExperimentalIcon } from '../icons'
import classes from './ExperimentalRibbon.module.css'
import { experimentalColor } from '../colors'
import { FeedbackModal } from './FeedbackForm'
import { StatusMark } from './StatusMark'

/** What a beta mark's tooltip says: the click is the way to tell us. */
const betaTooltip = "Still in beta: click to tell us what you think or what doesn't work"

interface ExperimentalRibbonProps {
  /** Content the ribbon is pinned to. */
  children: ReactNode
  /** Ribbon text. Defaults to "Beta". */
  label?: string
}

/**
 * Wraps any element and pins a small corner ribbon to it, flagging a feature as
 * not-yet-stable; a click on the ribbon opens the feedback dialog. For a
 * feature that is a whole view rather than one control, BetaMark beside its
 * title says the same.
 */
export function ExperimentalRibbon({ children, label = 'Beta' }: ExperimentalRibbonProps) {
  const [opened, { open, close }] = useDisclosure(false)
  return (
    <Box className={classes.wrapper}>
      <Tooltip label={betaTooltip} multiline maw={280}>
        <Badge
          component="button"
          type="button"
          className={classes.ribbon}
          leftSection={<ExperimentalIcon size={12} />}
          color={experimentalColor}
          variant="filled"
          size="xs"
          radius="sm"
          onClick={open}
          aria-label={`${label}: send feedback`}
        >
          {label}
        </Badge>
      </Tooltip>
      {children}
      <FeedbackModal opened={opened} onClose={close} />
    </Box>
  )
}

/**
 * "Beta" beside a view's title, for a whole view that isn't stable yet (the
 * swipe view); a click opens the feedback dialog. A single control takes
 * ExperimentalRibbon instead.
 */
export function BetaMark({
  onOpenChange,
}: {
  /**
   * Told when the feedback dialog opens and closes, so a modal the mark sits
   * in can ignore the Escape that closes the dialog (Mantine closes every
   * open modal on it).
   */
  onOpenChange?: (opened: boolean) => void
}) {
  const [opened, { open, close }] = useDisclosure(false, {
    onOpen: () => onOpenChange?.(true),
    onClose: () => onOpenChange?.(false),
  })
  return (
    <>
      <Tooltip label={betaTooltip} multiline maw={280}>
        <UnstyledButton onClick={open} aria-label="Beta: send feedback">
          <StatusMark icon={ExperimentalIcon} color={experimentalColor}>
            Beta
          </StatusMark>
        </UnstyledButton>
      </Tooltip>
      <FeedbackModal opened={opened} onClose={close} />
    </>
  )
}
