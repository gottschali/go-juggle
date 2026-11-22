import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'

/**
 * What the app knows about one kind of record (a trick, a list, a goal,
 * ...) that is the same for every kind: its name in the UI and how to
 * change and delete it. `EntityPage` and `EntityActions` read it, so a
 * model's views show the same actions in the same places and none of them
 * writes its own patch or delete mutation.
 *
 * `T` is the record as the API returns it; `F` is what an update sends.
 * A model without `update` has no edit action (or edits some other way),
 * and one without `remove` has no delete.
 */
export interface EntityModel<T extends { id: string }, F = never> {
  /** What it is called in sentences, singular and lower case: "routine". */
  noun: string
  /** Saves new field values; resolves to the stored record. */
  update?: (id: string, fields: F) => Promise<T>
  remove?: (id: string) => Promise<unknown>
  /** Refreshes the caches an update touched. */
  afterSave: (queryClient: QueryClient, saved: T) => void
  /**
   * Refreshes the caches a delete touched. `entity` is the deleted record
   * where the view had it, for a model whose caches depend on its fields
   * (a log's trick and session).
   */
  afterRemove: (queryClient: QueryClient, id: string, entity?: T) => void
}

/** Declares a model, inferring `T` and `F` from its functions. */
export const defineEntityModel = <T extends { id: string }, F = never>(
  model: EntityModel<T, F>,
): EntityModel<T, F> => model

interface EntityActionsOptions<T> {
  /** The record, handed to the model's `afterRemove`. */
  entity?: T
  /** `meta` for the save mutation, e.g. a guided tour event. */
  saveMeta?: Record<string, unknown>
}

/**
 * The save and delete mutations of one record, so a view calls
 * `save.mutate(fields)` or `remove.mutateAsync()` instead of declaring
 * mutations and their cache refreshes itself. Both show a failure beside
 * the form or confirmation that started them, so neither toasts.
 */
export function useEntityActions<T extends { id: string }, F>(
  model: EntityModel<T, F>,
  id: string,
  options: EntityActionsOptions<T> = {},
) {
  const queryClient = useQueryClient()
  const save = useMutation({
    mutationFn: (fields: F) => {
      if (!model.update) throw new Error(`A ${model.noun} cannot be edited`)
      return model.update(id, fields)
    },
    onSuccess: (saved) => model.afterSave(queryClient, saved),
    meta: { showsError: true, ...options.saveMeta },
  })
  const remove = useMutation({
    mutationFn: async () => {
      if (!model.remove) throw new Error(`A ${model.noun} cannot be deleted`)
      await model.remove(id)
    },
    onSuccess: () => model.afterRemove(queryClient, id, options.entity),
    meta: { showsError: true },
  })
  return { save, remove }
}
