import { queryOptions } from '@tanstack/react-query'
import { apiClient } from './client'
import type { Trivia, TriviaFields } from './types'

/** Facts about a siteswap and its rotations; public, no session needed. */
export const fetchTrivia = async (siteswap: string): Promise<Trivia[]> =>
  (await apiClient.get('shared.trivia', { searchParams: { siteswap } }).json<Trivia[] | null>()) ??
  []

export const createTrivia = async (id: string, fields: TriviaFields): Promise<Trivia> =>
  apiClient.post('shared.trivia', { json: { id, ...fields } }).json<Trivia>()

export const updateTrivia = async (id: string, fields: TriviaFields): Promise<Trivia> =>
  apiClient.put(`trivia/${id}`, { json: fields }).json<Trivia>()

export const deleteTrivia = async (id: string): Promise<void> => {
  await apiClient.delete(`trivia/${id}`)
}

const key = ['trivia'] as const

export const triviaQueries = {
  all: () => key,
  forPattern: (siteswap: string) =>
    queryOptions({
      queryKey: [...key, siteswap],
      queryFn: () => fetchTrivia(siteswap),
      retry: false,
    }),
}
