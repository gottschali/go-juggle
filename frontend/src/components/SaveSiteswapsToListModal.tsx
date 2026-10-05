import { Alert, Anchor, Button, Group, Modal, SegmentedControl, Select, Stack, Text, TextInput } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../api/auth'
import { addSiteswapsToList, createList, fetchLists } from '../api/lists'
import { uuidv7 } from '../lib/uuid'
import { ListIcon } from './ListIcon'

/** The most patterns one save sends; the API caps a batch at this size. */
export const MAX_SAVED_SITESWAPS = 2000

interface SaveSiteswapsToListModalProps {
  opened: boolean
  onClose: () => void
  notations: string[]
  /** Prefills the name when saving to a new list. */
  defaultName: string
  defaultDescription?: string
}

/**
 * Saves a batch of patterns (generator results, explorer finds, ...) to
 * one of the user's lists, or to a new one. Each pattern becomes the
 * user's trick for it, so the saved list is an ordinary list they can
 * reorder and edit afterwards.
 */
export function SaveSiteswapsToListModal({ opened, onClose, notations, defaultName, defaultDescription }: SaveSiteswapsToListModalProps) {
  const queryClient = useQueryClient()
  const listsQuery = useQuery({ queryKey: ['lists'], queryFn: fetchLists, enabled: opened })
  const own = (listsQuery.data ?? []).filter((l) => l.owned)
  const [target, setTarget] = useState<'new' | 'existing'>('new')
  const [name, setName] = useState(defaultName)
  const [listId, setListId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<{ listId: string; listName: string; added: number } | null>(null)

  const batch = notations.slice(0, MAX_SAVED_SITESWAPS)
  const save = useMutation({
    mutationFn: async () => {
      let id = listId
      let listName = own.find((l) => l.id === listId)?.name ?? ''
      if (target === 'new') {
        const list = await createList(uuidv7(), {
          name: name.trim(),
          description: defaultDescription,
          icon: 'ListBullets',
          visibility: 'private',
        })
        id = list.id
        listName = list.name
      }
      const added = await addSiteswapsToList(id!, batch)
      return { listId: id!, listName, added }
    },
    onSuccess: (result) => {
      setError(null)
      setSaved(result)
      queryClient.invalidateQueries({ queryKey: ['lists'] })
      queryClient.invalidateQueries({ queryKey: ['list-entries', result.listId] })
      queryClient.invalidateQueries({ queryKey: ['tricks'] })
      queryClient.invalidateQueries({ queryKey: ['tricks-readable'] })
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  const close = () => {
    setSaved(null)
    setError(null)
    onClose()
  }
  const canSave = batch.length > 0 && (target === 'new' ? name.trim() !== '' : listId !== null)

  return (
    <Modal opened={opened} onClose={close} title="Save patterns to a list">
      {saved ? (
        <Stack gap="sm">
          <Text size="sm">
            Added {saved.added} {saved.added === 1 ? 'pattern' : 'patterns'} to{' '}
            <Anchor component={Link} to={`/apps/lists?list=${saved.listId}`}>
              {saved.listName}
            </Anchor>
            {saved.added < batch.length ? ` (${batch.length - saved.added} were already on it)` : ''}.
          </Text>
          <Group justify="flex-end">
            <Button variant="subtle" onClick={close}>
              Close
            </Button>
            <Button component={Link} to={`/apps/lists?list=${saved.listId}`}>
              Open list
            </Button>
          </Group>
        </Stack>
      ) : (
        <Stack gap="sm">
          <Text size="sm">
            {batch.length} {batch.length === 1 ? 'pattern' : 'patterns'}
            {notations.length > batch.length ? ` (the first ${MAX_SAVED_SITESWAPS} of ${notations.length})` : ''} will be
            saved as tricks you can reorder and edit in the list afterwards.
          </Text>
          <SegmentedControl
            value={target}
            onChange={(v) => setTarget(v as 'new' | 'existing')}
            data={[
              { value: 'new', label: 'New list' },
              { value: 'existing', label: 'Existing list', disabled: own.length === 0 },
            ]}
          />
          {target === 'new' ? (
            <TextInput label="List name" value={name} onChange={(e) => setName(e.currentTarget.value)} data-autofocus />
          ) : (
            <Select
              label="List"
              placeholder="Pick one of your lists"
              data={own.map((l) => ({ value: l.id, label: l.name }))}
              value={listId}
              onChange={setListId}
              searchable
              leftSection={<ListIcon name={own.find((l) => l.id === listId)?.icon} size={16} />}
              renderOption={({ option }) => (
                <Group gap="xs" wrap="nowrap">
                  <ListIcon name={own.find((l) => l.id === option.value)?.icon} size={16} />
                  <Text size="sm">{option.label}</Text>
                </Group>
              )}
            />
          )}
          {error ? (
            <Alert color="red" title="Could not save">
              {error}
            </Alert>
          ) : null}
          <Group justify="flex-end">
            <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!canSave}>
              Save {batch.length} {batch.length === 1 ? 'pattern' : 'patterns'}
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  )
}
