import {
  Alert,
  Anchor,
  Button,
  Group,
  Modal,
  SegmentedControl,
  Select,
  Stack,
  Text,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../api/auth'
import { addSiteswapsToList, createList, fetchLists, type ListFields } from '../api/lists'
import type { ReusedTrick } from '../api/types'
import { uuidv7 } from '../lib/uuid'
import { ListForm } from './ListForm'
import { ListIcon } from './ListIcon'
import { listHref, trickHref } from '../lib/routes'
import { dangerColor, infoColor } from '../colors'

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
export function SaveSiteswapsToListModal({
  opened,
  onClose,
  notations,
  defaultName,
  defaultDescription,
}: SaveSiteswapsToListModalProps) {
  const queryClient = useQueryClient()
  const listsQuery = useQuery({ queryKey: ['lists'], queryFn: fetchLists, enabled: opened })
  const own = (listsQuery.data ?? []).filter((l) => l.owned)
  const [target, setTarget] = useState<'new' | 'existing'>('new')
  const [listId, setListId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<{
    listId: string
    listName: string
    added: number
    reused: ReusedTrick[]
  } | null>(null)

  const batch = notations.slice(0, MAX_SAVED_SITESWAPS)
  const save = useMutation({
    // A new list's fields come from the list form; an existing list is picked.
    mutationFn: async (fields?: ListFields) => {
      let id = listId
      let listName = own.find((l) => l.id === listId)?.name ?? ''
      if (fields) {
        const list = await createList(uuidv7(), fields)
        id = list.id
        listName = list.name
      }
      const { added, reused } = await addSiteswapsToList(id!, batch)
      return { listId: id!, listName, added, reused }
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
  const saveLabel = `Save ${batch.length} ${batch.length === 1 ? 'pattern' : 'patterns'}`

  return (
    <Modal opened={opened} onClose={close} title="Save patterns to a list">
      {saved ? (
        <Stack gap="sm">
          <Text size="sm">
            Added {saved.added} {saved.added === 1 ? 'pattern' : 'patterns'} to{' '}
            <Anchor component={Link} to={listHref(saved.listId)}>
              {saved.listName}
            </Anchor>
            {saved.added < batch.length
              ? ` (${batch.length - saved.added} were already on it)`
              : ''}
            .
          </Text>
          {saved.reused.length > 0 ? (
            <Alert color={infoColor} title="Saved as tricks you already had">
              <Stack gap={4}>
                <Text size="sm">
                  These patterns went in as your existing trick for that siteswap, under its name.
                  If one isn't the same trick, open it and change its siteswap, or copy it.
                </Text>
                {saved.reused.map((r) => (
                  <Text size="sm" key={r.trickId}>
                    {r.siteswap}:{' '}
                    <Anchor component={Link} to={trickHref(r.trickId)}>
                      {r.name}
                    </Anchor>
                  </Text>
                ))}
              </Stack>
            </Alert>
          ) : null}
          <Group justify="flex-end">
            <Button variant="subtle" onClick={close}>
              Close
            </Button>
            <Button component={Link} to={listHref(saved.listId)}>
              Open list
            </Button>
          </Group>
        </Stack>
      ) : (
        <Stack gap="sm">
          <Text size="sm">
            {batch.length} {batch.length === 1 ? 'pattern' : 'patterns'}
            {notations.length > batch.length
              ? ` (the first ${MAX_SAVED_SITESWAPS} of ${notations.length})`
              : ''}{' '}
            will be saved as tricks you can reorder and edit in the list afterwards.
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
            <ListForm
              initial={{ name: defaultName, description: defaultDescription }}
              submitLabel={saveLabel}
              pending={save.isPending}
              error={error}
              onSubmit={(fields) => save.mutate(fields)}
            />
          ) : (
            <>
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
              {error ? (
                <Alert color={dangerColor} title="Could not save">
                  {error}
                </Alert>
              ) : null}
              <Group justify="flex-end">
                <Button
                  onClick={() => save.mutate(undefined)}
                  loading={save.isPending}
                  disabled={batch.length === 0 || listId === null}
                >
                  {saveLabel}
                </Button>
              </Group>
            </>
          )}
        </Stack>
      )}
    </Modal>
  )
}
