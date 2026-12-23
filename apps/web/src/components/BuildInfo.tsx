import { Anchor, Text, Tooltip } from '@mantine/core'
import { useTranslation } from 'react-i18next'

export const repoUrl = 'https://github.com/gottschali/go-juggle'

/** The running build's version, linking to its commit when known. Small print for the sidebar. */
export function BuildInfo() {
  const { t } = useTranslation()
  const builtAt = new Date(__APP_BUILD_TIME__).toLocaleString()
  const label = (
    <Text size="xs" c="dimmed" ff="monospace" span>
      {__APP_VERSION__}
    </Text>
  )
  return (
    <Tooltip
      label={
        __APP_COMMIT__
          ? t('app.builtBuiltAtAPP', {
              builtAt,
              __APP_COMMIT__: __APP_COMMIT__.slice(0, 12),
            })
          : t('app.builtBuiltAt', { builtAt })
      }
      position="top-start"
    >
      <Text size="xs" c="dimmed" px="xs">
        {t('app.version')}{' '}
        {__APP_COMMIT__ ? (
          <Anchor
            href={`${repoUrl}/commit/${__APP_COMMIT__}`}
            target="_blank"
            rel="noreferrer"
            c="dimmed"
            underline="hover"
          >
            {label}
          </Anchor>
        ) : (
          label
        )}
      </Text>
    </Tooltip>
  )
}
