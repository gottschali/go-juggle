import type { TooltipProps } from '@mantine/core'
import { useMergedRef } from '@mantine/hooks'
import {
  cloneElement,
  useId,
  useRef,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react'
import { useHoverOpen } from '../hooks/useHoverOpen'
import { LazyTooltip } from './LazyTooltip'

/**
 * How long the mouse rests on a link before its preview shows, so moving
 * across a page doesn't flash every preview on the way. Every preview of a
 * link waits this long: a pattern, a trick, a help article, a glossary word.
 */
export const PREVIEW_OPEN_DELAY = 500

type TargetProps = HTMLAttributes<HTMLElement> & { ref?: Ref<HTMLElement> }

/** A card takes the page's colors instead of the tooltip's inverted ones. */
const cardStyles: TooltipProps['styles'] = {
  tooltip: {
    '--tooltip-bg': 'var(--mantine-color-body)',
    '--tooltip-color': 'var(--mantine-color-text)',
    border: '1px solid var(--mantine-color-default-border)',
    boxShadow: 'var(--mantine-shadow-md)',
  },
}

/**
 * A card that previews what a link leads to, shown once the mouse has
 * rested on it for PREVIEW_OPEN_DELAY (or the keyboard has moved to it).
 * On a touch screen there is no preview and a tap just follows the link.
 * The label is only rendered while the card is open, so a preview that has
 * to fetch its contents fetches them then. The child must take a ref: an
 * Anchor, a router Link, a span.
 *
 * SiteswapMention previews a pattern and TrickPreview a trick with this;
 * for a help article use HelpPreview, for a glossary word Term.
 */
export function HoverPreview({
  label,
  children,
  ...tooltip
}: { label: ReactNode; children: ReactElement } & Omit<
  TooltipProps,
  'children' | 'opened' | 'events' | 'target' | 'openDelay' | 'id'
>) {
  // A Tooltip, not a HoverCard: a HoverCard marks its target as opening a
  // dialog, which a link may not say.
  const child = children as ReactElement<TargetProps>
  const { opened, handlers } = useHoverOpen(PREVIEW_OPEN_DELAY)
  const id = useId()
  const target = useRef<HTMLElement>(null)
  const ref = useMergedRef(target, child.props.ref)
  return (
    <>
      <LazyTooltip
        id={id}
        target={target}
        opened={opened}
        position="top"
        multiline
        styles={cardStyles}
        label={label}
        {...tooltip}
      />
      {cloneElement(child, {
        ref,
        ...handlers,
        'aria-describedby': opened ? id : child.props['aria-describedby'],
      })}
    </>
  )
}
