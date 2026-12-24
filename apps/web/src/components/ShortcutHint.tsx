import { Box, Tooltip, type TooltipProps } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { cloneElement, type ReactElement, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { media } from '../breakpoints'
import { withShortcut } from '../lib/translationText'

/** The keys `aria-keyshortcuts` names otherwise than a keyboard writes them. */
const ARIA_KEYS: Record<string, string> = {
  '←': 'ArrowLeft',
  '→': 'ArrowRight',
  '↑': 'ArrowUp',
  '↓': 'ArrowDown',
  '⌫': 'Backspace',
  Esc: 'Escape',
}

/**
 * A control with its keyboard shortcut written small in its top left corner,
 * as a key's legend, so the shortcuts are learnt by looking at the controls.
 * The one way the app shows a shortcut: the animator, the video tools, the
 * Siteswap Game and the transition grid all use it. Given a `label`, it
 * also puts the control in a Tooltip saying what it does and its keys, so
 * the two never disagree.
 *
 * The control gets `aria-keyshortcuts`; the legend is hidden from screen
 * readers, not drawn where a finger is the main pointer, and left out where
 * the control already shows its key (a pad's ↑, a key of a keypad). It
 * takes the control's text colour, so it reads on a filled button too.
 */
export function ShortcutHint({
  shortcut,
  label,
  tooltipProps,
  children,
}: {
  /**
   * The key, as written on the keyboard (F, Esc, Space, ←, a comma), or the
   * keys that do the same. The legend shows the shortest of them.
   */
  shortcut: string | string[]
  /** What the control does, for a tooltip that adds the keys. */
  label?: string
  /** The tooltip's placement, or `withinPortal: false` for a full screen stage. */
  tooltipProps?: Omit<TooltipProps, 'label' | 'children'>
  children: ReactElement<{ 'aria-keyshortcuts'?: string; children?: ReactNode }>
}) {
  const { i18n } = useTranslation()
  const touch = useMediaQuery(media.coarsePointer)
  const keys = typeof shortcut === 'string' ? [shortcut] : shortcut
  const legend = keys.reduce((shortest, key) => (key.length < shortest.length ? key : shortest))
  const own = children.props.children
  // a comma or full stop sits on the baseline: larger and raised, its mark
  // comes where the letters' tops are, rather than low and faint
  const low = /^[,.;:]$/.test(legend)
  const control = cloneElement(
    children,
    { 'aria-keyshortcuts': keys.map((key) => ARIA_KEYS[key] ?? key).join(' ') },
    ...(Array.isArray(own) ? own : [own]),
    touch || own === legend ? null : (
      <Box
        component="span"
        aria-hidden
        fz={low ? 14 : 9}
        fw={low ? 800 : 600}
        lh={1}
        pos="absolute"
        top={low ? -7 : 1}
        left={2}
        opacity={0.7}
        style={{ pointerEvents: 'none' }}
      >
        {legend}
      </Box>
    ),
  )
  if (!label) return control
  const written = new Intl.ListFormat(i18n.language, { type: 'disjunction' }).format(keys)
  return (
    <Tooltip label={withShortcut(label, written)} {...tooltipProps}>
      {control}
    </Tooltip>
  )
}
