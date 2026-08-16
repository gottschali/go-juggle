import { apiClient } from './client'
import type { Trick } from './types'

export const fetchTricks = async (): Promise<Trick[]> => apiClient.get('tricks').json<Trick[]>()

export const createTrick = async (id: string, name: string): Promise<Trick> =>
  apiClient.post('tricks', { json: { id, name } }).json<Trick>()

export const renameTrick = async (id: string, name: string): Promise<Trick> =>
  apiClient.patch(`tricks/${id}`, { json: { name } }).json<Trick>()

export const deleteTrick = async (id: string): Promise<void> => {
  await apiClient.delete(`tricks/${id}`)
}
