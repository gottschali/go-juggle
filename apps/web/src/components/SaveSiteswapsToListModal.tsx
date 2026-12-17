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
import { ErrorAlert } from './ErrorAlert'
import { trickQueries } from '../api/tricks'
import { addSiteswapsToList, listQueries, type ListFields } from '../api/lists'
import type { ReusedTrick } from '../api/types'
import { uuidv7 } from '../lib/uuid'
import { ListForm } from './ListForm'
import { ListIcon } from './ListIcon'
import { listHref, trickHref } from '../lib/routes'
import { infoColor } from '../colors'
import { useTranslation } from 'react-i18next'
import { entityName } from '../lib/entityName'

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
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const listsQuery = useQuery({ ...listQueries.list(), enabled: opened })
  const own = (listsQuery.data ?? []).filter((l) => l.owned)
  const [target, setTarget] = useState<'new' | 'existing'>('new')
  const [listId, setListId] = useState<string | null>(null)
  const [saved, setSaved] = useState<{
    listId: string
    listName: string
    added: number
    reused: ReusedTrick[]
  } | null>(null)

  const batch = notations.slice(0, MAX_SAVED_SITESWAPS)
  const save = useMutation({
    // A new list's fields come from the list form; an existing list is picked.
    // A new list is created by the same request, so a failed save leaves none behind.
    mutationFn: async (fields?: ListFields) => {
      const id = fields ? uuidv7() : listId!
      const listName = fields ? fields.name : (own.find((l) => l.id === listId)?.name ?? '')
      const { added, reused } = await addSiteswapsToList(id, batch, fields)
      return { listId: id, listName, added, reused }
    },
    onSuccess: (result) => {
      setSaved(result)
      queryClient.invalidateQueries({ queryKey: listQueries.all() })
      queryClient.invalidateQueries({ queryKey: trickQueries.all() })
    },
    meta: { showsError: true },
  })

  const close = () => {
    setSaved(null)
    save.reset()
    onClose()
  }
  const saveLabel = t('shared.saveCountPatterns', {
    defaultValue_one: 'Save {{count}} pattern',
    defaultValue_other: 'Save {{count}} patterns',
    count: batch.length,
  })

  return (
    <Modal
      opened={opened}
      onClose={close}
      title={t('list.savePatternsToAList', 'Save patterns to a list')}
    >
      {saved ? (
        <Stack gap="sm">
          <Text size="sm">
            {t('shared.addedCountPatternsTo', {
              defaultValue_one: 'Added {{count}} pattern to',
              defaultValue_other: 'Added {{count}} patterns to',
              count: saved.added,
            })}{' '}
            <Anchor component={Link} to={listHref(saved.listId)}>
              {saved.listName}
            </Anchor>
            {saved.added < batch.length
              ? t('list.valWereAlreadyOnIt', '({{val}} were already on it)', {
                  val: batch.length - saved.added,
                })
              : ''}
            .
          </Text>
          {saved.reused.length > 0 ? (
            <Alert
              color={infoColor}
              title={t('list.savedAsTricksYouAlreadyHad', 'Saved as tricks you already had')}
            >
              <Stack gap={4}>
                <Text size="sm">
                  {t(
                    'list.thesePatternsWentInAsYourExistingTrick',
                    "These patterns went in as your existing trick for that siteswap, under its name. If one isn't the same trick, open it and change its siteswap, or copy it.",
                  )}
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
              {t('common:close', 'Close')}
            </Button>
            <Button component={Link} to={listHref(saved.listId)}>
              {t('list.openList', 'Open list')}
            </Button>
          </Group>
        </Stack>
      ) : (
        <Stack gap="sm">
          <Text size="sm">
            {batch.length}{' '}
            {batch.length === 1 ? t('shared.pattern', 'pattern') : t('shared.patterns', 'patterns')}
            {notations.length > batch.length
              ? t(
                  'list.theFirstMaxSavedSiteswapsOfLength',
                  '(the first {{MAX_SAVED_SITESWAPS}} of {{length}})',
                  { MAX_SAVED_SITESWAPS, length: notations.length },
                )
              : ''}{' '}
            {t(
              'list.willBeSavedAsTricksYouCanReorderAndEdit',
              'will be saved as tricks you can reorder and edit in the list afterwards.',
            )}
          </Text>
          <SegmentedControl
            value={target}
            onChange={(v) => setTarget(v as 'new' | 'existing')}
            data={[
              {
                value: 'new',
                label: t('shared.newEntity', 'New {{entity}}', { entity: entityName('list', 1) }),
              },
              {
                value: 'existing',
                label: t('list.existingList', 'Existing list'),
                disabled: own.length === 0,
              },
            ]}
          />
          {target === 'new' ? (
            <ListForm
              initial={{ name: defaultName, description: defaultDescription }}
              submitLabel={saveLabel}
              pending={save.isPending}
              error={save.error}
              onSubmit={(fields) => save.mutate(fields)}
            />
          ) : (
            <>
              <Select
                label={t('shared.list', 'List')}
                placeholder={t('list.pickOneOfYourLists', 'Pick one of your lists')}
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
              <ErrorAlert error={save.error} title={t('shared.couldNotSave', 'Could not save')} />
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
