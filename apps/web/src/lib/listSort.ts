import type { TrickList } from '../api/types'

export type ListOrder = 'progress' | 'completion' | 'name' | 'newest' | 'tricks'

export const listOrderOptions: { value: ListOrder; label: string }[] = [
  { value: 'progress', label: 'In progress first' },
  { value: 'completion', label: 'Completion' },
  { value: 'name', label: 'Name' },
  { value: 'newest', label: 'Newest' },
  { value: 'tricks', label: 'Most tricks' },
]

/**
 * lists in the given order. completion puts the furthest along first: by
 * the share of goals achieved, then by how far along the rest are.
 * progress keeps the server's order but moves finished lists to the end.
 * A list without goals is never "finished", so it stays where it is.
 */
export function sortLists(lists: TrickList[], order: ListOrder): TrickList[] {
  const sorted = [...lists]
  switch (order) {
    case 'progress':
      return sorted.sort((a, b) => Number(a.completed) - Number(b.completed))
    case 'completion':
      return sorted.sort(
        (a, b) =>
          b.totalCompletion - a.totalCompletion || b.relativeCompletion - a.relativeCompletion,
      )
    case 'name':
      return sorted.sort((a, b) => a.name.localeCompare(b.name))
    case 'newest':
      return sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    case 'tricks':
      return sorted.sort((a, b) => b.itemCount - a.itemCount)
  }
}
