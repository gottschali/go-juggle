import { Alert, Text, type AlertProps, type TextProps } from '@mantine/core'
import { errorMessage } from '../api/auth'
import { dangerColor } from '../colors'

interface ErrorAlertProps extends Omit<AlertProps, 'children'> {
  /**
   * The failure: a mutation's or a query's `error`, or `latestError` of
   * several mutations. Renders nothing without one.
   */
  error: unknown
  /** Tighter, in small text: inside a modal's form or a card. */
  compact?: boolean
}

/**
 * A failure shown beside what failed, saying why: the server's reason
 * (`errorMessage`). For a form or a modal, which stays open with what was
 * typed for another try; give its mutation `meta: { showsError: true }` so
 * no toast repeats it. A failure with nothing to show it beside is a toast
 * (lib/notify.ts), which every other mutation gets on its own. In a
 * popover or a narrow column, `ErrorText`.
 */
export function ErrorAlert({ error, compact, color = dangerColor, ...props }: ErrorAlertProps) {
  if (!error) return null
  return (
    <Alert color={color} p={compact ? 'xs' : undefined} {...props}>
      {compact ? <Text size="xs">{errorMessage(error)}</Text> : errorMessage(error)}
    </Alert>
  )
}

interface ErrorTextProps extends Omit<TextProps, 'children'> {
  /** As `ErrorAlert`'s. */
  error: unknown
}

/** `ErrorAlert` as a line of small text, where a box does not fit: a popover, a toolbar. */
export function ErrorText({ error, ...props }: ErrorTextProps) {
  if (!error) return null
  return (
    <Text size="xs" c={dangerColor} role="alert" {...props}>
      {errorMessage(error)}
    </Text>
  )
}
