import { AppShell, Anchor, Burger, Group, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { AppMeta } from '../../appRegistry'
import { shellHeader, shellNavbar, shellPadding } from '../../shellLayout'
import { HeaderBrand } from '../HeaderBrand'

interface PrerenderedShellProps {
  /** On a page below an app's own: the app, which the header names. */
  above?: AppMeta
  children: ReactNode
}

/** A page's first screen in the app's shell, laid out as App.tsx does. */
export function PrerenderedShell({ above, children }: PrerenderedShellProps) {
  const { t } = useTranslation()
  return (
    <AppShell
      header={shellHeader}
      navbar={{ ...shellNavbar, collapsed: { mobile: true, desktop: false } }}
      padding={shellPadding}
      // Global names (index.css): the app has no use for them, so a module's
      // styles would not be in the build.
      classNames={{ navbar: 'prerendered-navbar', main: 'prerendered-main' }}
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group wrap="nowrap" miw={0}>
            <Burger size="sm" hiddenFrom="sm" aria-label={t('app.toggleNavigation')} />
            <Burger size="sm" opened visibleFrom="sm" aria-label={t('app.toggleNavigation')} />
            <Group gap="xs" wrap="nowrap" miw={0}>
              <HeaderBrand compact={Boolean(above)} />
              {above ? (
                <Group gap={6} wrap="nowrap" miw={0}>
                  <Text c="dimmed" aria-hidden>
                    /
                  </Text>
                  <Anchor component={Link} to={above.to} c="inherit" underline="never" truncate>
                    {above.label}
                  </Anchor>
                </Group>
              ) : null}
            </Group>
          </Group>
          <Text size="sm" c="dimmed" visibleFrom="sm" style={{ whiteSpace: 'nowrap' }}>
            {t('common.tagline')}
          </Text>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar />
      <AppShell.Main>{children}</AppShell.Main>
    </AppShell>
  )
}
