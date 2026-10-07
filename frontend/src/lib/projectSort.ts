import type { Project } from '../api/types'

export type ProjectOrder = 'progress' | 'completion' | 'name' | 'newest'

export const projectOrderOptions: { value: ProjectOrder; label: string }[] = [
  { value: 'progress', label: 'In progress first' },
  { value: 'completion', label: 'Completion' },
  { value: 'name', label: 'Name' },
  { value: 'newest', label: 'Newest' },
]

/**
 * projects in the given order. completion puts the furthest along first:
 * by the share of goals achieved, then by how far along the rest are.
 * progress keeps the server's (newest first) order but moves finished
 * projects to the end.
 */
export function sortProjects(projects: Project[], order: ProjectOrder): Project[] {
  const sorted = [...projects]
  switch (order) {
    case 'progress':
      return sorted.sort((a, b) => Number(a.completed) - Number(b.completed))
    case 'completion':
      return sorted.sort(
        (a, b) => b.totalCompletion - a.totalCompletion || b.relativeCompletion - a.relativeCompletion,
      )
    case 'name':
      return sorted.sort((a, b) => a.name.localeCompare(b.name))
    case 'newest':
      return sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }
}
