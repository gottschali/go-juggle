import { Anchor, Stack, Text } from '@mantine/core'
import { legacyGeneratorUrl } from '../api/client'
import { PlaceholderPanel } from './PlaceholderPanel'

export function SiteswapGeneratorPanel() {
  return (
    <Stack gap="sm">
      <PlaceholderPanel
        status="Generator migration is in progress."
        details="We'll bring the current generator into the React app."
      />
      <Text size="sm">
        Use the{' '}
        <Anchor href={legacyGeneratorUrl} target="_blank" rel="noreferrer">
          legacy generator
        </Anchor>{' '}
        until the migration lands.
      </Text>
    </Stack>
  )
}
