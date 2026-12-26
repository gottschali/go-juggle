import { AppShell, Burger, Group, Text } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { shellHeader, shellNavbar, shellPadding } from '../../shellLayout'
import { HeaderBrand } from '../HeaderBrand'
import { LandingPage } from './LandingPage'

/** The landing page's first screen in the app's shell, laid out as App.tsx does. */
export function PrerenderedShell() {
  const { t } = useTranslation()
  return (
    <AppShell
      header={shellHeader}
      navbar={{ ...shellNavbar, collapsed: { mobile: true, desktop: false } }}
      padding={shellPadding}
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group wrap="nowrap" miw={0}>
            <Burger size="sm" hiddenFrom="sm" aria-label={t('app.toggleNavigation')} />
            <Burger size="sm" opened visibleFrom="sm" aria-label={t('app.toggleNavigation')} />
            <HeaderBrand />
          </Group>
          <Text size="sm" c="dimmed" visibleFrom="sm" style={{ whiteSpace: 'nowrap' }}>
            {t('common.tagline')}
          </Text>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar />
      <AppShell.Main>
        <LandingPage />
      </AppShell.Main>
    </AppShell>
  )
}
