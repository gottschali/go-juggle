import { ActionIcon, Group, Text, Tooltip } from '@mantine/core'
import { AddIcon, CloseAddFormIcon } from '../icons'
import { useTranslation } from 'react-i18next'

/** A section heading, matching the practice sections below it. */
export function SectionTitle({ children }: { children: string }) {
  return (
    <Text size="sm" fw={500}>
      {children}
    </Text>
  )
}

/**
 * A section heading with a small add button beside it, which opens the
 * section's add form. Outside edit mode the forms stay out of the way
 * until asked for; in edit mode they are open and the button is gone.
 */
export function EditableSectionTitle({
  children,
  addLabel,
  adding,
  editing,
  onToggle,
}: {
  children: string
  addLabel: string
  adding: boolean
  editing: boolean
  onToggle: () => void
}) {
  const { t } = useTranslation()
  return (
    <Group gap={4}>
      <SectionTitle>{children}</SectionTitle>
      {editing ? null : (
        <Tooltip label={adding ? t('common:close', 'Close') : addLabel}>
          <ActionIcon size="sm" aria-label={addLabel} onClick={onToggle}>
            {adding ? <CloseAddFormIcon size={12} /> : <AddIcon size={12} />}
          </ActionIcon>
        </Tooltip>
      )}
    </Group>
  )
}
