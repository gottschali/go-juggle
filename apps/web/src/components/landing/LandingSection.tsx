import { Anchor, Grid, Group, List, Paper, Stack, Text, ThemeIcon, Title } from '@mantine/core'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { OnwardIcon, type Icon } from '../../icons'
import { helpTopicOf } from '../../lib/help'
import { HelpPreview } from '../HelpPreview'
import { JugglingLoader, JugglingLoaderSuspense } from '../JugglingLoader'
import { useTranslation } from 'react-i18next'

/**
 * A link inside a section's text: in-app through the router, anything else
 * in a new tab. A link to a help article previews it on hover.
 */
export function SectionLink({ to, children }: { to: string; children: ReactNode }) {
  if (/^https?:/.test(to)) {
    return (
      <Anchor href={to} target="_blank" rel="noopener noreferrer" inherit>
        {children}
      </Anchor>
    )
  }
  return (
    <HelpPreview topic={helpTopicOf(to) ?? ''}>
      <Anchor component={Link} to={to} inherit>
        {children}
      </Anchor>
    </HelpPreview>
  )
}

/**
 * One of the landing page's sections: an icon, a title (a link where the
 * section has a page), what it offers as a short list, and optionally a
 * preview of it beside the card, below it on a phone. The preview is
 * suspended on its own, so a lazily imported one does not hold up the text,
 * and mounted only once it comes near the screen (NearScreen).
 *
 * For a mini app's own page use MiniAppPage; this is a pointer to it.
 */
export function LandingSection({
  icon: SectionIcon,
  title,
  to,
  intro,
  children,
  onward,
  preview,
}: {
  icon: Icon
  title: string
  /** Where the title leads: the section's own page. */
  to?: string
  /** A sentence before the list. */
  intro?: ReactNode
  /** The list of what it offers, as List.Item elements. */
  children: ReactNode
  /** A last link on to more, under the list. */
  onward?: { label: string; to: string }
  preview?: ReactNode
}) {
  const { t } = useTranslation()
  const card = (
    <Paper p="lg" radius="lg">
      <Stack gap="sm">
        <Group gap="sm" wrap="nowrap">
          <ThemeIcon size={44} radius="xl" variant="light">
            <SectionIcon size={24} />
          </ThemeIcon>
          <Title order={2} size="h3">
            {to ? (
              <Anchor component={Link} to={to} inherit c="inherit">
                {title}
              </Anchor>
            ) : (
              title
            )}
          </Title>
        </Group>
        {intro ? (
          <Text size="sm" c="dimmed">
            {intro}
          </Text>
        ) : null}
        <List size="sm" spacing={4}>
          {children}
        </List>
        {onward ? (
          <Anchor component={Link} to={onward.to} size="sm" fw={500}>
            <Group gap={4} component="span">
              {onward.label}
              <OnwardIcon size={14} />
            </Group>
          </Anchor>
        ) : null}
      </Stack>
    </Paper>
  )
  if (!preview) return card
  return (
    <Grid>
      <Grid.Col span={{ base: 12, md: 6 }}>{card}</Grid.Col>
      <Grid.Col span={{ base: 12, md: 6 }}>
        <NearScreen
          placeholder={
            <JugglingLoader message={t('landing.loadingPreview', 'Loading preview...')} />
          }
        >
          <JugglingLoaderSuspense message={t('landing.loadingPreview', 'Loading preview...')}>
            {preview}
          </JugglingLoaderSuspense>
        </NearScreen>
      </Grid.Col>
    </Grid>
  )
}

/**
 * Its children, mounted once they come within a screen's reach and kept
 * from then on; the placeholder until then. The previews are the landing
 * page's heaviest part, and on a phone they are all below the fold: this
 * keeps them out of the page's first render, and its load.
 */
function NearScreen({ placeholder, children }: { placeholder: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    if (near || !ref.current) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true)
      },
      { rootMargin: '200px' },
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [near])
  return <div ref={ref}>{near ? children : placeholder}</div>
}

/** A caption under a preview, saying what it is (and that it is an example). */
export function PreviewCaption({ children }: { children: ReactNode }) {
  return (
    <Text size="xs" c="dimmed" ta="center">
      {children}
    </Text>
  )
}
