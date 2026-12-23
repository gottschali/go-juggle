import { Box, type BoxProps } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { cloneElement, type ComponentPropsWithRef, type ReactElement } from 'react'
import { media } from '../breakpoints'

/**
 * A control with its keyboard shortcut written small at its top left, as a
 * key's legend, so the shortcuts are learnt by looking at the controls. The
 * control gets `aria-keyshortcuts`; the legend is hidden from screen readers
 * and not drawn where a finger is the main pointer. It passes a Tooltip's
 * ref and handlers through, so it goes inside the Tooltip, around the control.
 */
export function ShortcutHint({
  shortcut,
  children,
  ...rest
}: {
  /** The key, as written on the keyboard: F, M, a comma. */
  shortcut: string
  children: ReactElement<{ 'aria-keyshortcuts'?: string }>
} & BoxProps &
  Omit<ComponentPropsWithRef<'span'>, 'children' | keyof BoxProps>) {
  const touch = useMediaQuery(media.coarsePointer)
  return (
    <Box component="span" pos="relative" display="inline-flex" {...rest}>
      {cloneElement(children, { 'aria-keyshortcuts': shortcut })}
      {touch ? null : (
        <Box
          component="span"
          aria-hidden
          c="dimmed"
          fz={9}
          fw={600}
          lh={1}
          pos="absolute"
          top={1}
          left={2}
          style={{ pointerEvents: 'none' }}
        >
          {shortcut}
        </Box>
      )}
    </Box>
  )
}
