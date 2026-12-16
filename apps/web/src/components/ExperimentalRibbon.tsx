import { ActionIcon, Badge, Box, Tooltip, UnstyledButton } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import type { ReactNode } from 'react'
import { ExperimentalIcon } from '../icons'
import classes from './ExperimentalRibbon.module.css'
import { experimentalColor } from '../colors'
import { FeedbackModal } from './FeedbackForm'
import { StatusMark } from './StatusMark'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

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
export function ExperimentalRibbon({
  children,
  label = i18next.t('ui.beta', 'Beta'),
}: ExperimentalRibbonProps) {
  const { t } = useTranslation()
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
          aria-label={t('ui.labelSendFeedback', '{{label}}: send feedback', { label })}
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
  const { t } = useTranslation()
  const [opened, { open, close }] = useDisclosure(false, {
    onOpen: () => onOpenChange?.(true),
    onClose: () => onOpenChange?.(false),
  })
  return (
    <>
      <Tooltip label={betaTooltip} multiline maw={280}>
        <UnstyledButton onClick={open} aria-label={t('ui.betaSendFeedback', 'Beta: send feedback')}>
          <StatusMark icon={ExperimentalIcon} color={experimentalColor}>
            {t('ui.beta', 'Beta')}
          </StatusMark>
        </UnstyledButton>
      </Tooltip>
      <FeedbackModal opened={opened} onClose={close} />
    </>
  )
}

/**
 * The Beta badge after the app's name in the header: the app as a whole is
 * still early and much of it is moving. On a phone only its flask, where the
 * header is full. A click opens the feedback dialog, as every beta mark's
 * does.
 */
export function AppBetaMark() {
  const { t } = useTranslation()
  const [opened, { open, close }] = useDisclosure(false)
  const tooltip = t(
    'ui.goJuggleIsStillEarlyMuchIsMovingClickTo',
    "Go Juggle is still early: much is moving. Click to tell us what you think or what doesn't work",
  )
  return (
    <>
      <Tooltip label={tooltip} multiline maw={280}>
        <Badge
          component="button"
          type="button"
          visibleFrom="sm"
          className={classes.appMark}
          leftSection={<ExperimentalIcon size={10} />}
          color={experimentalColor}
          variant="filled"
          size="xs"
          radius="sm"
          onClick={open}
          aria-label={t('ui.betaSendFeedback', 'Beta: send feedback')}
        >
          {t('ui.beta', 'Beta')}
        </Badge>
      </Tooltip>
      <Tooltip label={tooltip} multiline maw={280}>
        <ActionIcon
          hiddenFrom="sm"
          variant="transparent"
          c={experimentalColor}
          onClick={open}
          aria-label={t('ui.betaSendFeedback', 'Beta: send feedback')}
        >
          <ExperimentalIcon size={18} />
        </ActionIcon>
      </Tooltip>
      <FeedbackModal opened={opened} onClose={close} />
    </>
  )
}
