import { queryOptions } from '@tanstack/react-query'
import { apiClient } from './client'
import type { Tag, TagAssignment } from './types'
import { signedInRead } from '../lib/session'

export const fetchTags = async (): Promise<Tag[]> => apiClient.get('shared.tags').json<Tag[]>()

export const createTag = async (id: string, name: string, color?: string): Promise<Tag> =>
  apiClient.post('shared.tags', { json: { id, name, color } }).json<Tag>()

/** Renames a tag, recolors it, or both; an empty color clears it back to the derived one. */
export const updateTag = async (
  id: string,
  fields: { name?: string; color?: string },
): Promise<Tag> => apiClient.patch(`tags/${id}`, { json: fields }).json<Tag>()

export const deleteTag = async (id: string): Promise<void> => {
  await apiClient.delete(`tags/${id}`)
}

export const fetchTagsForTrick = async (trickId: string): Promise<Tag[]> =>
  apiClient.get(`tricks/${trickId}/tags`).json<Tag[]>()

export const assignTag = async (trickId: string, tagId: string): Promise<void> => {
  await apiClient.post(`tricks/${trickId}/tags/${tagId}`)
}

export const removeTag = async (trickId: string, tagId: string): Promise<void> => {
  await apiClient.delete(`tricks/${trickId}/tags/${tagId}`)
}

/** Which of the current user's tags are on which tricks, all at once. */
export const fetchTagAssignments = async (): Promise<TagAssignment[]> =>
  apiClient.get('tags/assignments').json<TagAssignment[]>()

// The tags, the assignments, and one trick's tags all answer the same
// question from different ends, and a tag edit moves all three: one
// subtree, so `['tags']` is the single invalidation they need.
const key = ['tags'] as const

export const tagQueries = {
  all: () => key,
  list: () => queryOptions({ queryKey: [...key, 'all'], queryFn: signedInRead([], fetchTags) }),
  /** Which tags are on which trick, for every tag at once. */
  assignments: () =>
    queryOptions({
      queryKey: [...key, 'assignments'],
      queryFn: signedInRead([], fetchTagAssignments),
    }),
  forTrick: (trickId: string) =>
    queryOptions({
      queryKey: [...key, 'trick', trickId],
      queryFn: () => fetchTagsForTrick(trickId),
    }),
}
