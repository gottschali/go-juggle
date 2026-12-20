import { Anchor, Group, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { LoveIcon } from '../icons'
import { staticPages } from '../lib/routes'
import { KofiButton } from './KofiEmbed'
import { Trans, useTranslation } from 'react-i18next'

/** The static pages, and who made this, at the bottom of the navigation. */
export function SidebarFooter({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation()
  // Rows far enough apart for a finger to hit the link it means.
  return (
    <Stack gap="xs" px="xs" pb={4}>
      <Group gap="xs">
        {staticPages.map((p) => (
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a router link (to, not href): Enter fires its click
          <Anchor key={p.to} component={Link} to={p.to} size="xs" c="dimmed" onClick={onNavigate}>
            {p.label}
          </Anchor>
        ))}
        <KofiButton size="xs" dimmed />
      </Group>
      <Text size="xs" c="dimmed">
        <Trans
          i18nKey="app.madeLoveAli"
          components={{
            love: (
              <LoveIcon
                size={11}
                weight="fill"
                aria-label={t('app.love')}
                style={{ verticalAlign: 'middle' }}
              />
            ),
            author: (
              <Anchor
                href="https://www.instagram.com/ali.g.juggles/"
                target="_blank"
                rel="noreferrer"
                size="xs"
                c="dimmed"
                underline="hover"
              >
                @ali.g.juggles
              </Anchor>
            ),
          }}
        />
      </Text>
    </Stack>
  )
}
