import { Loader, Text } from '@mantine/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  addTemplateEntry,
  deleteTemplateEntry,
  moveTemplateEntry,
  setTemplateConstraints,
  templateQueries,
  updateTemplateEntry,
} from '../api/templates'
import type { TemplateEntry } from '../api/types'
import { invalidateConstraints } from '../lib/invalidate'
import { EntityPage } from './entity/EntityPage'
import { templateModel } from './entity/models'
import { ListIcon } from './ListIcon'
import { PlanEntryList, type PlanEntryApi } from './PlanEntryList'
import { StampTemplateButton } from './StampTemplateButton'
import { TemplateForm } from './TemplateForm'
import { TrainingConstraints } from './TrainingConstraints'
import { useTranslation } from 'react-i18next'

/**
 * A routine's page: its entries in the order the session runs them, each
 * with the bar it asks for. The same editor as a plan's, minus the
 * progress: a routine has no session to read logs from.
 */
export function TemplateDetail({
  templateId,
  onDeleted,
}: {
  templateId: string
  onDeleted: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const templateQuery = useQuery(templateQueries.detail(templateId))
  const entriesKey = templateQueries.entries(templateId).queryKey
  const entriesQuery = useQuery(templateQueries.entries(templateId))

  const api: PlanEntryApi<TemplateEntry> = {
    add: (input) => addTemplateEntry(templateId, input),
    update: updateTemplateEntry,
    move: moveTemplateEntry,
    remove: deleteTemplateEntry,
  }

  return (
    <EntityPage
      model={templateModel}
      query={templateQuery}
      onDeleted={onDeleted}
      title={(template) => template.name}
      icon={(template) => <ListIcon name={template.icon} size={18} />}
      actions={(template) => <StampTemplateButton templateId={template.id} />}
      editForm={(template, form) => (
        <TemplateForm
          initial={{
            name: template.name,
            description: template.description ?? undefined,
            icon: template.icon ?? undefined,
          }}
          submitLabel={t('common:save', 'Save')}
          pending={form.pending}
          error={form.error}
          onSubmit={form.submit}
        />
      )}
      deleteNote={(template) =>
        t(
          'ui.nameWithItsEntriesTheSessionsAlready',
          '{{name}}, with its entries. The sessions already stamped from it keep their plans.',
          { name: template.name },
        )
      }
    >
      {(template) => (
        <>
          {template.description ? <Text size="sm">{template.description}</Text> : null}
          {entriesQuery.isLoading ? (
            <Loader />
          ) : (
            <PlanEntryList
              entries={entriesQuery.data ?? []}
              queryKey={entriesKey}
              api={api}
              emptyText={t(
                'ui.nothingInThisRoutineYetAddTheTricksIt',
                'Nothing in this routine yet. Add the tricks it runs through, in order.',
              )}
              constraints={template.constraints}
              removeLabel={t('ui.removeFromTheRoutine', 'Remove from the routine')}
              constraintsControl={
                <TrainingConstraints
                  value={template.constraints}
                  onSave={async (constraints) => {
                    await setTemplateConstraints(template.id, constraints)
                    invalidateConstraints(queryClient)
                  }}
                  description={t(
                    'ui.everyPlanMadeFromThisRoutineStartsWith',
                    'Every plan made from this routine starts with these constraints.',
                  )}
                />
              }
            />
          )}
        </>
      )}
    </EntityPage>
  )
}
