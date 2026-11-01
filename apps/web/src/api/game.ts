import { queryOptions } from '@tanstack/react-query'
import { apiClient } from './client'
import type { GameRecords } from './types'

/** The signed-in user's Siteswap Game records (zeros for none). */
export const fetchGameRecords = async (): Promise<GameRecords> =>
  apiClient.get('game-records').json<GameRecords>()

/** Raises the records to these values where they are higher; returns the records now. */
export const raiseGameRecords = async (records: GameRecords): Promise<GameRecords> =>
  apiClient.put('game-records', { json: records }).json<GameRecords>()

const key = ['game'] as const

export const gameQueries = {
  all: () => key,
  records: () => queryOptions({ queryKey: [...key, 'records'], queryFn: fetchGameRecords }),
}
