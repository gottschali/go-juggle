import { apiClient } from './client'
import type { Project } from './types'

/** The current user's projects, newest first, with their goals' progress. */
export const fetchProjects = async (): Promise<Project[]> => apiClient.get('projects').json<Project[]>()

export const fetchProject = async (id: string): Promise<Project> => apiClient.get(`projects/${id}`).json<Project>()

export const createProject = async (input: {
  id: string
  name: string
  description?: string
  goalIds?: string[]
  visibility?: Project['visibility']
  icon?: string
}): Promise<Project> => apiClient.post('projects', { json: input }).json<Project>()

/** Omitted fields are kept; an empty description or icon clears it. */
export const updateProject = async (
  id: string,
  patch: { name?: string; description?: string; visibility?: Project['visibility']; icon?: string },
): Promise<Project> =>
  apiClient.patch(`projects/${id}`, { json: patch }).json<Project>()

export const deleteProject = async (id: string): Promise<void> => {
  await apiClient.delete(`projects/${id}`)
}

export const addGoalToProject = async (projectId: string, goalId: string): Promise<Project> =>
  apiClient.put(`projects/${projectId}/goals/${goalId}`).json<Project>()

/** Takes a goal out of a project; the goal itself stays. */
export const removeGoalFromProject = async (projectId: string, goalId: string): Promise<Project> =>
  apiClient.delete(`projects/${projectId}/goals/${goalId}`).json<Project>()
