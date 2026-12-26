import { Anchor, Group, Text } from '@mantine/core'
import { useClickOutside } from '@mantine/hooks'
import { useId, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { glossaryTerm } from '../lib/glossary'
import { glossaryHref } from '../lib/routes'
import { useHoverOpen } from '../hooks/useHoverOpen'
import { PREVIEW_OPEN_DELAY } from './HoverPreview'
import { LazyTooltip } from './LazyTooltip'
import classes from './Term.module.css'
import { useTranslation } from 'react-i18next'

/**
 * A glossary word in running text, underlined dashed: resting the mouse
 * on it (or tabbing to it) shows the term's one-line definition, a click
 * opens its page. On a touch screen the first tap shows the definition
 * and a second one opens the page. Markdown documents get these on their
 * own (MarkdownContent); use Term for a word in the app's own UI, such as
 * a property's label. For a link to a help article about the app itself,
 * use HelpLink.
 *
 * Inside something clickable of its own (a sortable column's header), pass
 * `link={false}`: the word then only shows its definition, and the click
 * is the header's. The term's icon, where it has one, heads the tooltip;
 * `withIcon` puts it before the word too.
 */
export function Term({
  id,
  link = true,
  withIcon = false,
  children,
}: {
  id: string
  link?: boolean
  /** The term's icon before the word, where the term has one. */
  withIcon?: boolean
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const term = glossaryTerm(id)
  const { opened, setOpened, handlers } = useHoverOpen(PREVIEW_OPEN_DELAY)
  const tooltipId = useId()
  // Whether the last pointer was a finger, which a hover can't come from.
  const [touch, setTouch] = useState(false)
  // A tooltip opened by a tap closes on a tap anywhere else.
  const ref = useClickOutside<HTMLAnchorElement & HTMLSpanElement>(
    () => setOpened(false),
    ['pointerdown'],
  )

  if (!term) {
    if (import.meta.env.DEV) console.error(`Term: no glossary term "${id}"`)
    return <>{children}</>
  }

  const targetProps = {
    ref,
    className: classes.term,
    'aria-describedby': opened ? tooltipId : undefined,
    ...handlers,
    onPointerDown: (event: PointerEvent) => setTouch(event.pointerType !== 'mouse'),
    onClick: (event: MouseEvent) => {
      // A tap shows what a hover would; a second one follows the link.
      if (touch && !opened) {
        event.preventDefault()
        if (!link) event.stopPropagation()
        setOpened(true)
      } else setOpened(false)
    },
  }
  // Passed as children rather than spread, so the a11y lint sees the
  // anchor has content.
  const TermIcon = term.icon
  const content = (
    <>
      {withIcon && TermIcon ? <TermIcon className={classes.icon} aria-hidden /> : null}
      {children ?? term.title}
    </>
  )

  const more = link && term.hasMore ? (touch ? t('help.tapAgain') : t('help.click')) : null

  return (
    <>
      <LazyTooltip
        id={tooltipId}
        target={ref}
        opened={opened}
        inline
        multiline
        w={300}
        position="top"
        withArrow
        label={
          <>
            <Group gap={6} wrap="nowrap">
              {TermIcon ? <TermIcon size={16} aria-hidden /> : null}
              <Text size="sm" fw={600} inherit>
                {term.title}
              </Text>
            </Group>
            {term.short}
            {more ? (
              <Text size="xs" mt={4} inherit opacity={0.8}>
                {more}
              </Text>
            ) : null}
          </>
        }
      />
      {link ? (
        <Anchor component={Link} to={glossaryHref(id)} underline="never" {...targetProps}>
          {content}
        </Anchor>
      ) : (
        <Text component="span" inherit {...targetProps}>
          {content}
        </Text>
      )}
    </>
  )
}
