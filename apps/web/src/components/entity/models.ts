import { deleteGoal, updateGoal, type UpdateGoalInput } from '../../api/goals'
import { deleteList, listQueries, updateList, type ListFields } from '../../api/lists'
import { deletePlan, planQueries } from '../../api/plans'
import { deletePracticeLog, deletePracticeSession, practiceQueries } from '../../api/practice'
import { statsQueries } from '../../api/stats'
import {
  deleteTemplate,
  templateQueries,
  updateTemplate,
  type TemplateFields,
} from '../../api/templates'
import { deleteTrick, trickQueries, updateTrick } from '../../api/tricks'
import type {
  Goal,
  Plan,
  PracticeLog,
  PracticeSession,
  PracticeTemplate,
  Trick,
  TrickInput,
  TrickList,
} from '../../api/types'
import { invalidateGoals, invalidatePracticeData } from '../../lib/invalidate'
import { defineEntityModel } from './model'

// One model per kind of record: how it is named, saved, deleted, and what
// to refresh afterwards. Views of the record read this instead of each
// declaring the mutations again.

export const trickModel = defineEntityModel<Trick, TrickInput>({
  noun: 'trick',
  update: updateTrick,
  remove: deleteTrick,
  afterSave: (queryClient, saved) => {
    queryClient.setQueryData(trickQueries.detail(saved.id).queryKey, saved)
    queryClient.invalidateQueries({ queryKey: trickQueries.all() })
  },
  afterRemove: (queryClient, id) => {
    queryClient.invalidateQueries({ queryKey: trickQueries.all() })
    queryClient.invalidateQueries({ queryKey: listQueries.all() })
    queryClient.removeQueries({ queryKey: trickQueries.allForTrick(id) })
  },
})

export const listModel = defineEntityModel<TrickList, ListFields>({
  noun: 'list',
  // The form always says which prop: none clears it.
  update: (id, fields) => updateList(id, { ...fields, prop: fields.prop ?? '' }),
  remove: deleteList,
  afterSave: (queryClient, saved) => {
    queryClient.setQueryData(listQueries.detail(saved.id).queryKey, saved)
    queryClient.invalidateQueries({ queryKey: listQueries.all() })
  },
  afterRemove: (queryClient) => {
    queryClient.invalidateQueries({ queryKey: listQueries.all() })
  },
})

/** A practice routine: the API and the database call it a template. */
export const templateModel = defineEntityModel<PracticeTemplate, TemplateFields>({
  noun: 'routine',
  update: updateTemplate,
  remove: deleteTemplate,
  afterSave: (queryClient) => {
    queryClient.invalidateQueries({ queryKey: templateQueries.all() })
  },
  afterRemove: (queryClient) => {
    queryClient.invalidateQueries({ queryKey: templateQueries.all() })
  },
})

/** A plan is edited field by field on its page, so it has no whole-record update. */
export const planModel = defineEntityModel<Plan>({
  noun: 'plan',
  remove: deletePlan,
  afterSave: (queryClient) => {
    queryClient.invalidateQueries({ queryKey: planQueries.all() })
  },
  afterRemove: (queryClient) => {
    queryClient.invalidateQueries({ queryKey: planQueries.all() })
  },
})

/** A session is changed field by field on its page, and only an empty one can be deleted. */
export const sessionModel = defineEntityModel<PracticeSession>({
  noun: 'session',
  remove: deletePracticeSession,
  afterSave: (queryClient) => {
    queryClient.invalidateQueries({ queryKey: practiceQueries.sessions().queryKey })
  },
  afterRemove: (queryClient) => {
    queryClient.invalidateQueries({ queryKey: practiceQueries.sessions().queryKey })
    queryClient.invalidateQueries({ queryKey: statsQueries.allActivity() })
  },
})

/** A log is deleted from its session's page or its trick's; it is not edited as a whole. */
export const practiceLogModel = defineEntityModel<PracticeLog>({
  noun: 'log',
  remove: deletePracticeLog,
  afterSave: (queryClient) => {
    queryClient.invalidateQueries({ queryKey: practiceQueries.allLogs() })
  },
  afterRemove: (queryClient, _id, log) => {
    if (log?.sessionId) {
      queryClient.invalidateQueries({
        queryKey: practiceQueries.sessionLogs(log.sessionId).queryKey,
      })
    }
    if (log) invalidatePracticeData(queryClient, log.trickId)
  },
})

export const goalModel = defineEntityModel<Goal, UpdateGoalInput>({
  noun: 'goal',
  update: updateGoal,
  remove: deleteGoal,
  afterSave: (queryClient) => invalidateGoals(queryClient),
  afterRemove: (queryClient) => invalidateGoals(queryClient),
})
