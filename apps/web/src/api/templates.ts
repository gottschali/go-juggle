import { queryOptions } from '@tanstack/react-query'
import { apiClient } from './client'
import type {
  Bar,
  Plan,
  PlanEntryKind,
  PracticeTemplate,
  TemplateEntry,
  TrickConstraints,
} from './types'
import { signedInRead } from '../lib/session'

/**
 * Practice templates: the blueprint a recurring session is stamped out
 * of. Same shape as a plan and its entries, minus the
 * progress, since a template has no session to read logs from.
 */

export const fetchTemplates = async (): Promise<PracticeTemplate[]> =>
  apiClient.get('practice-templates').json<PracticeTemplate[]>()

export const fetchTemplate = async (id: string): Promise<PracticeTemplate> =>
  apiClient.get(`practice-templates/${id}`).json<PracticeTemplate>()

export interface TemplateFields {
  name: string
  description?: string
  /** A Phosphor icon name, like a list's. */
  icon?: string
}

/**
 * A template by hand, from a session that went well, or from a list.
 * Seeding from either is a conversion: the template is free to diverge
 * afterwards and nothing keeps them in step.
 */
export const createTemplate = async (
  id: string,
  fields: TemplateFields & { fromSessionId?: string; fromListId?: string },
): Promise<PracticeTemplate> =>
  apiClient.post('practice-templates', { json: { id, ...fields } }).json<PracticeTemplate>()

/** Sets the training constraints (#147) a template's plans start with; undefined clears them. */
export const setTemplateConstraints = async (
  id: string,
  constraints: TrickConstraints | undefined,
): Promise<PracticeTemplate> =>
  apiClient
    .put(`practice-templates/${id}/constraints`, { json: constraints ? { constraints } : {} })
    .json<PracticeTemplate>()

/** Renames a template and replaces its description and icon; an empty one clears the field. */
export const updateTemplate = async (
  id: string,
  fields: TemplateFields,
): Promise<PracticeTemplate> =>
  apiClient
    .patch(`practice-templates/${id}`, {
      json: {
        name: fields.name,
        description: fields.description ?? null,
        icon: fields.icon ?? null,
      },
    })
    .json<PracticeTemplate>()

/** Deleting a template leaves the sessions stamped from it alone, so per-template history outlives the blueprint. */
export const deleteTemplate = async (id: string): Promise<void> => {
  await apiClient.delete(`practice-templates/${id}`)
}

export const fetchTemplateEntries = async (id: string): Promise<TemplateEntry[]> =>
  apiClient.get(`practice-templates/${id}/entries`).json<TemplateEntry[]>()

export interface TemplateEntryInput {
  id: string
  kind: PlanEntryKind
  trickId?: string
  note?: string
  /** This entry's own bar; omit to use the trick's criterion. */
  bar?: Bar
  /** Only a total-duration bar can ring. */
  alarm?: boolean
}

export const addTemplateEntry = async (
  templateId: string,
  input: TemplateEntryInput,
): Promise<TemplateEntry> =>
  apiClient.post(`practice-templates/${templateId}/entries`, { json: input }).json<TemplateEntry>()

/** Like a plan entry's: both fields replace what is stored, so the note has to be passed back to keep it. */
export const updateTemplateEntry = async (
  id: string,
  fields: { note: string | null; bar: Bar | null; alarm?: boolean },
): Promise<TemplateEntry> =>
  apiClient.patch(`practice-template-entries/${id}`, { json: fields }).json<TemplateEntry>()

export const moveTemplateEntry = async (
  id: string,
  neighbours: { afterId: string | null; beforeId: string | null },
): Promise<TemplateEntry> =>
  apiClient
    .post(`practice-template-entries/${id}/move`, { json: neighbours, retry: 0 })
    .json<TemplateEntry>()

export const deleteTemplateEntry = async (id: string): Promise<void> => {
  await apiClient.delete(`practice-template-entries/${id}`)
}

/**
 * Runs a template: it is stamped into a plan, which is then an ordinary
 * plan, editable before and during the session. Without a day it fills
 * the "Up next" queue, which has to be free.
 */
export const stampTemplate = async (
  templateId: string,
  planId: string,
  scheduledFor: string,
): Promise<Plan> =>
  apiClient
    .post(`practice-templates/${templateId}/plan`, { json: { id: planId, scheduledFor } })
    .json<Plan>()

// A routine template, its entries, and the list of them: one subtree, so
// `['practice-templates']` refreshes all three.
const key = ['practice-templates'] as const

export const templateQueries = {
  all: () => key,
  list: () =>
    queryOptions({ queryKey: [...key, 'all'], queryFn: signedInRead([], fetchTemplates) }),
  detail: (id: string) =>
    queryOptions({ queryKey: [...key, id], queryFn: () => fetchTemplate(id) }),
  entries: (id: string) =>
    queryOptions({ queryKey: [...key, id, 'entries'], queryFn: () => fetchTemplateEntries(id) }),
}
