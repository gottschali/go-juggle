import { Anchor, Text, Tooltip } from '@mantine/core'

const repoUrl = 'https://github.com/gottschali/go-juggle'

/** The running build's version, linking to its commit when known. Small print for the sidebar. */
export function BuildInfo() {
  const builtAt = new Date(__APP_BUILD_TIME__).toLocaleString()
  const label = (
    <Text size="xs" c="dimmed" ff="monospace" span>
      {__APP_VERSION__}
    </Text>
  )
  return (
    <Tooltip
      label={`Built ${builtAt}${__APP_COMMIT__ ? ` from ${__APP_COMMIT__.slice(0, 12)}` : ''}`}
      position="top-start"
    >
      <Text size="xs" c="dimmed" px="xs">
        Version{' '}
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
