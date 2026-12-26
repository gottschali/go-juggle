import { Group, Kbd, Text, UnstyledButton } from '@mantine/core'
import { useOs } from '@mantine/hooks'
import { SearchIcon } from '../icons'
import classes from './SearchButton.module.css'
import { useTranslation } from 'react-i18next'

/**
 * Looks like a search field and names the shortcut of `AppSpotlight`, which
 * `onClick` opens (the navbar counts up its `openRequests`).
 */
export function SearchButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation()
  const os = useOs({ getValueInEffect: false })
  const mac = os === 'macos' || os === 'ios'
  return (
    <UnstyledButton
      className={classes.searchButton}
      aria-keyshortcuts={mac ? 'Meta+K' : 'Control+K'}
      onClick={onClick}
    >
      <Group gap="xs" wrap="nowrap">
        <SearchIcon size={18} />
        <Text size="md" c="dimmed" flex={1}>
          {t('common.search')}
        </Text>
        {/* aria-keyshortcuts says it to a screen reader. */}
        <Kbd size="xs" visibleFrom="sm" aria-hidden>
          {mac ? t('app.k') : t('app.ctrlK')}
        </Kbd>
      </Group>
    </UnstyledButton>
  )
}
