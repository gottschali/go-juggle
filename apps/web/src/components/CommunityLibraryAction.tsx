import { Button, Group, Text } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { trickLabel } from '../api/tricks'
import type { Trick } from '../api/types'
import { AddIcon, DoneIcon } from '../icons'

/** A community trick's way into the library: Add, Restore when archived, or a mark once it is there. */
export function CommunityLibraryAction({
  trick,
  inLibrary,
  archived,
  disabled,
  loading,
  onAdd,
}: {
  trick: Trick
  inLibrary: boolean
  archived: boolean
  disabled?: boolean
  loading?: boolean
  onAdd: () => void
}) {
  const { t } = useTranslation()
  if (inLibrary && !archived) {
    return (
      // As tall as the button it replaces, so the card keeps its size.
      <Group gap={4} h={30} wrap="nowrap" c="dimmed" style={{ flexShrink: 0 }}>
        <DoneIcon size={14} aria-hidden />
        <Text size="xs">{t('tricks.communityCatalog.library')}</Text>
      </Group>
    )
  }
  return (
    <Button
      size="xs"
      variant="default"
      leftSection={archived ? null : <AddIcon size={14} />}
      style={{ flexShrink: 0 }}
      aria-label={t('tricks.communityCatalog.valTrickLabelLibrary', {
        val: archived ? t('tricks.restore') : t('common.add'),
        trickLabel: trickLabel(trick),
      })}
      disabled={disabled}
      loading={loading}
      onClick={onAdd}
    >
      {archived ? t('tricks.restoreLibrary') : t('common.add')}
    </Button>
  )
}
