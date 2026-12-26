import { Anchor, Divider, Group, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { LoveIcon } from '../icons'
import { staticPages } from '../lib/routes'
import { BuildInfo } from './BuildInfo'
import { Deferred } from './Deferred'
import { KofiButton } from './KofiEmbed'
import classes from './PageFooter.module.css'
import { Trans, useTranslation } from 'react-i18next'

/** The static pages, who made this and the version, at the bottom of every page. */
export function PageFooter() {
  const { t } = useTranslation()
  // Rows far enough apart for a finger to hit the link it means.
  return (
    <Stack component="footer" className={classes.footer} gap="xs" align="center" mt="xl" pb="md">
      <Deferred>
        <Divider w="100%" />
        <Group gap="xs" justify="center">
          {staticPages.map((p) => (
            <Anchor key={p.to} component={Link} to={p.to} size="xs" c="dimmed">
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
        <BuildInfo />
      </Deferred>
    </Stack>
  )
}
