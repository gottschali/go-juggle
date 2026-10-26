import { Group, Kbd, Text, UnstyledButton } from '@mantine/core'
import { useOs } from '@mantine/hooks'
import { SearchIcon } from '../icons'
import classes from './SearchButton.module.css'

/**
 * Looks like a search field and names the shortcut of `AppSpotlight`, which
 * `onClick` opens (the navbar counts up its `openRequests`).
 */
export function SearchButton({ onClick }: { onClick: () => void }) {
  const os = useOs()
  const mac = os === 'macos' || os === 'ios'
  return (
    <UnstyledButton
      className={classes.searchButton}
      aria-keyshortcuts={mac ? 'Meta+K' : 'Control+K'}
      onClick={onClick}
    >
      <Group gap="xs" wrap="nowrap">
        <SearchIcon size={16} />
        <Text size="sm" c="dimmed" flex={1}>
          Search
        </Text>
        {/* aria-keyshortcuts says it to a screen reader. */}
        <Kbd size="xs" visibleFrom="sm" aria-hidden>
          {mac ? '⌘K' : 'Ctrl+K'}
        </Kbd>
      </Group>
    </UnstyledButton>
  )
}
