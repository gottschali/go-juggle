import { Button, Menu, Stack, Text } from '@mantine/core'
import { useClipboard } from '@mantine/hooks'
import { Link } from 'react-router-dom'
import { useDetectedSiteswap } from '../hooks/useDetectedSiteswap'
import { appAt, patternApps, patternHref } from '../appRegistry'
import { CopyIcon, DoneIcon, DropdownIcon, OpenInIcon } from '../icons'
import {
  ALL_FEATURES,
  describeFeatures,
  featuresOf,
  unsupportedFeatures,
  type PatternFeature,
} from '../lib/patternFeatures'
import { PATTERN_SITES } from '../lib/patternSites'
import { useTranslation } from 'react-i18next'

/** What the Pattern Animator draws: one juggler, whatever the notation (isAnimatable). */
const ANIMATOR_SUPPORTS: PatternFeature[] = ['sync', 'multiplex']

interface OpenPatternInProps {
  pattern: string
  /** An app (its registry id) to leave out of the list, the one the menu is in. */
  without?: string
  /** The pattern's own page on Juggling Records, opened in place of a search there. */
  recordsUrl?: string
  /** The Pattern Animator opened as a trick is thrown, to offer it too. */
  animatorHref?: string
  /**
   * Open at this point of the page, with no button, until `onClose`: a right
   * click on a pattern's link. Left out, the menu hangs from an "Open in" button.
   */
  at?: { x: number; y: number; onClose: () => void }
}

/**
 * Where to open a siteswap: the app's own pages that take a pattern, then
 * other juggling sites (passist, Juggling Lab, Juggling Records, the Juggle
 * Wiki) in a new tab. A page or site that can't handle the pattern's notation
 * (the game takes no sync pattern) is greyed out, saying why. Hangs from a
 * button, or opens at the cursor for a right click on a `SiteswapLink`, where
 * it stands in for the browser's own menu and so also copies the pattern (a
 * long press on a phone opens it rather than selecting the text).
 */
export function OpenPatternIn({
  pattern,
  without,
  recordsUrl,
  animatorHref,
  at,
}: OpenPatternInProps) {
  const { t } = useTranslation()
  // The analysis is cached, so a pattern shown with its info costs nothing.
  const { info } = useDetectedSiteswap(pattern, 0)
  const needed = info ? featuresOf(info) : []
  const jugglers = info?.jugglers ?? 1
  const close = at?.onClose
  const clipboard = useClipboard({ timeout: 1500 })
  const animator = animatorHref ? appAt('/apps/pattern-animator') : undefined

  // One element per entry, blocked or not: swapping a focused item for another
  // when the analysis arrives would drop the focus and close the menu.
  const items = (
    <Menu.Dropdown>
      {at ? (
        <>
          {/* Stays open, saying it copied, until a tap elsewhere closes it. */}
          <Menu.Item
            closeMenuOnClick={false}
            leftSection={clipboard.copied ? <DoneIcon size={16} /> : <CopyIcon size={16} />}
            onClick={() => clipboard.copy(pattern)}
          >
            {clipboard.copied ? t('common.copied') : t('common.copy')}
          </Menu.Item>
          <Menu.Divider />
        </>
      ) : null}
      <Menu.Label>{t('siteswap.openPatternIn.openPattern', { pattern })}</Menu.Label>
      {patternApps
        .filter((app) => app.id !== without)
        .map((app) => {
          const unsupported = unsupportedFeatures(needed, app.pattern?.supports ?? [])
          return (
            <Entry
              key={app.id}
              blocked={unsupported}
              onNavigate={close}
              item={{
                component: Link,
                to: patternHref(app, pattern),
              }}
              icon={<app.Icon size={16} />}
              name={app.navLabel ?? app.label}
            />
          )
        })}
      {animator && animatorHref ? (
        <Entry
          blocked={unsupportedFeatures(needed, ANIMATOR_SUPPORTS)}
          onNavigate={close}
          item={{ component: Link, to: animatorHref }}
          icon={<animator.Icon size={16} />}
          name={animator.navLabel ?? animator.label}
        />
      ) : null}
      <Menu.Divider />
      <Menu.Label>{t('siteswap.openPatternIn.elsewhere')}</Menu.Label>
      {PATTERN_SITES.map((site) => (
        <Entry
          key={site.id}
          blocked={unsupportedFeatures(needed, site.supports ?? ALL_FEATURES)}
          onNavigate={close}
          item={{
            component: 'a',
            href:
              site.id === 'juggling-records' && recordsUrl
                ? recordsUrl
                : site.href(pattern, jugglers),
            target: '_blank',
            rel: 'noopener noreferrer',
          }}
          external
          name={site.name}
          description={site.description}
        />
      ))}
    </Menu.Dropdown>
  )

  if (at) {
    return (
      <Menu
        opened
        onClose={at.onClose}
        position="bottom-start"
        withinPortal
        trapFocus
        // Opened on mount, the dropdown is display:none for its first frame, when the
        // focus trap looks for something to focus and warns. No transition, no such frame.
        transitionProps={{ duration: 0 }}
      >
        <Menu.Target>
          <span
            aria-hidden
            style={{ position: 'fixed', left: at.x, top: at.y, width: 0, height: 0 }}
          />
        </Menu.Target>
        {items}
      </Menu>
    )
  }
  return (
    <Menu position="bottom-end">
      <Menu.Target>
        <Button variant="default" size="xs" rightSection={<DropdownIcon size={12} />}>
          {t('siteswap.openPatternIn.open')}
        </Button>
      </Menu.Target>
      {items}
    </Menu>
  )
}

type EntryTarget =
  | { component: typeof Link; to: string }
  | { component: 'a'; href: string; target: string; rel: string }

function Entry({
  item,
  blocked,
  icon,
  external,
  name,
  description,
  onNavigate,
}: {
  item: EntryTarget
  /** The kinds of notation the pattern has that this entry can't take. */
  blocked: ReturnType<typeof unsupportedFeatures>
  /** The app's icon, on the left; a site has none. */
  icon?: React.ReactNode
  /** A site outside the app, opened in a new tab: marked by the one external icon on the right. */
  external?: boolean
  name: string
  description?: string
  onNavigate?: () => void
}) {
  const { t } = useTranslation()
  const disabled = blocked.length > 0
  const note = disabled
    ? t('siteswap.openPatternIn.noDescribeFeaturesPatterns', {
        describeFeatures: describeFeatures(blocked),
      })
    : description
  return (
    <Menu.Item
      {...(item as object)}
      disabled={disabled}
      aria-disabled={disabled}
      leftSection={icon}
      rightSection={external && !disabled ? <OpenInIcon size={14} /> : undefined}
      onClick={(event: React.MouseEvent) => {
        if (disabled) event.preventDefault()
        else onNavigate?.()
      }}
    >
      <Stack gap={0}>
        <Text size="sm">{name}</Text>
        {note ? (
          <Text size="xs" c="dimmed">
            {note}
          </Text>
        ) : null}
      </Stack>
    </Menu.Item>
  )
}
