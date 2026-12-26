import { Tooltip, type TooltipProps } from '@mantine/core'
import { useLazyOpen } from '../hooks/useLazyOpen'

interface LazyTooltipProps extends Omit<TooltipProps, 'children' | 'opened' | 'events'> {
  opened: boolean
  /** The label's id, for the target's `aria-describedby` while it is open. */
  id: string
}

/**
 * The Tooltip of `target`, which says itself when it is open, mounted when it
 * first opens: for what a page has many of, such as links with a preview.
 */
export function LazyTooltip({ opened: wanted, id, label, ...props }: LazyTooltipProps) {
  const { mounted, opened } = useLazyOpen(wanted)
  return mounted ? (
    <Tooltip
      opened={opened}
      events={{ hover: false, focus: false, touch: false }}
      label={<div id={id}>{label}</div>}
      {...props}
    />
  ) : null
}
