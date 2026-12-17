import { Group, Loader, Stack, Title } from '@mantine/core'
import { type ReactNode } from 'react'
import { ErrorAlert } from '../ErrorAlert'
import { EntityActions, type EntityActionsProps } from './EntityActions'
import type { EntityModel } from './model'
import { useTranslation } from 'react-i18next'
import { loadFailedText } from '../../lib/translationText'

/** The part of a query result a page reads: pass the `useQuery` result as it is. */
interface EntityQuery<T> {
  data: T | undefined
  isLoading: boolean
  error: unknown
}

export interface EntityPageProps<T extends { id: string }, F> extends Pick<
  EntityActionsProps<T, F>,
  | 'editForm'
  | 'onEdit'
  | 'editInMenu'
  | 'canEdit'
  | 'canDelete'
  | 'menuItems'
  | 'deleteNote'
  | 'deleteWhat'
> {
  model: EntityModel<T, F>
  /** The record's read, e.g. `useQuery(listQueries.detail(id))`. */
  query: EntityQuery<T>
  /** Called once the record is deleted, to leave its page. */
  onDeleted: () => void

  /** Optional content above the title and actions. */
  banner?: (entity: T) => ReactNode

  /** Header, left: the record's title. Without it the header shows only the back button and icon. */
  title?: (entity: T) => ReactNode
  /** Header, left: an icon before the title. */
  icon?: (entity: T) => ReactNode
  /** Header, left: badges after the title. */
  badges?: (entity: T) => ReactNode
  /** Header, right: the record's own actions (start it, share it), before Edit and the dots. */
  actions?: (entity: T) => ReactNode

  /** Shown when the read failed, in place of the default alert; e.g. a log in prompt. */
  renderError?: (error: unknown) => ReactNode
  /** Shown when the read worked but found nothing. */
  notFound?: ReactNode

  /** What the page shows: everything between the header and the footer. */
  children: (entity: T) => ReactNode
  /** Below the content, for what closes the page rather than being part of it. */
  footer?: (entity: T) => ReactNode
}

/**
 * The page of one record: a header with a back button, the title, and the
 * record's actions (Edit, then a dots menu ending in Delete), then the
 * content the caller gives, then an optional footer. Every record's page
 * is this, so a trick, a list, a routine and a plan look and behave alike;
 * what differs is only what is passed in.
 *
 * Loading, the load failing and the record not existing are handled here.
 * Editing and deleting go through the model (`defineEntityModel`), so a
 * page passes the form and what the delete will lose, not mutations.
 */
export function EntityPage<T extends { id: string }, F = never>({
  model,
  query,
  onDeleted,
  banner,
  title,
  icon,
  badges,
  actions,
  renderError,
  notFound,
  children,
  footer,
  ...actionProps
}: EntityPageProps<T, F>) {
  const { t } = useTranslation()
  const entity = query.data
  if (query.isLoading) return <Loader />

  return (
    <Stack gap="md">
      {entity ? banner?.(entity) : null}
      {/* The title keeps its natural width, so actions that do not fit beside it wrap below, right-aligned; it only wraps itself when it is longer than the line. */}
      <Group justify="space-between" wrap="wrap" gap="xs">
        {/* Only when there is something to put in it: an empty one would still claim a line. */}
        {title || icon || badges ? (
          <Group gap="xs" wrap="nowrap" miw={0} style={{ flex: '1 1 auto' }}>
            {entity ? <Group style={{ flexShrink: 0 }}>{icon?.(entity)}</Group> : null}
            {title ? (
              <Title order={2} size="h4" style={{ overflowWrap: 'anywhere' }}>
                {entity ? title(entity) : model.noun.charAt(0).toUpperCase() + model.noun.slice(1)}
              </Title>
            ) : null}
            {entity ? (
              <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
                {badges?.(entity)}
              </Group>
            ) : null}
          </Group>
        ) : null}
        {entity ? (
          <Group gap={4} wrap="wrap" justify="flex-end" ml="auto">
            {actions?.(entity)}
            <EntityActions model={model} entity={entity} onDeleted={onDeleted} {...actionProps} />
          </Group>
        ) : null}
      </Group>

      {query.error
        ? (renderError?.(query.error) ?? (
            <ErrorAlert
              error={query.error}
              title={loadFailedText(t('common.thisNoun', { noun: model.noun }))}
            />
          ))
        : entity
          ? null
          : notFound}

      {entity ? children(entity) : null}
      {entity ? footer?.(entity) : null}
    </Stack>
  )
}
