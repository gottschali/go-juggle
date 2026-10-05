import { apiClient } from './client'
import type { Tag, TagAssignment } from './types'

export const fetchTags = async (): Promise<Tag[]> => apiClient.get('tags').json<Tag[]>()

export const createTag = async (id: string, name: string): Promise<Tag> =>
  apiClient.post('tags', { json: { id, name } }).json<Tag>()

export const renameTag = async (id: string, name: string): Promise<Tag> =>
  apiClient.patch(`tags/${id}`, { json: { name } }).json<Tag>()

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
