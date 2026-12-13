import { Button, Paper, Stack, Text, Title } from '@mantine/core'
import { Link } from 'react-router-dom'
import { TrickListsIcon, UploadIcon } from '../icons'

/**
 * What the trick library shows in place of its table while it has no
 * tricks: the three ways to get some, with importing as the big action
 * since it fills a library in one go. Adding one by hand is the form
 * above it, which this points at rather than repeating.
 */
export function LibraryOnboarding({ onImport }: { onImport: () => void }) {
  return (
    <Paper p="lg" radius="md">
      <Stack gap="md" align="center" ta="center">
        <Stack gap={4}>
          <Title order={5}>Your library is empty</Title>
          <Text size="sm" c="dimmed" maw={460}>
            Add a trick above with a name, a siteswap or both. Or start from a public list, such as
            the Library of Juggling, and copy the tricks you want. Or bring in the records you
            already keep.
          </Text>
        </Stack>
        <Button
          size="lg"
          leftSection={<UploadIcon size={24} />}
          onClick={onImport}
          data-testid="onboarding-import"
        >
          Import your records
        </Button>
        <Text size="xs" c="dimmed" mt={-8}>
          From juggling-records.com or The Juggling Edge
        </Text>
        <Button
          component={Link}
          to="/apps/lists"
          variant="subtle"
          size="xs"
          leftSection={<TrickListsIcon size={14} />}
        >
          Browse public lists
        </Button>
      </Stack>
    </Paper>
  )
}
