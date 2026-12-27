import { queryOptions } from '@tanstack/react-query'
import { apiClient } from './client'
import type { Device, WaitingDevice } from './types'
import { signedInRead } from '../lib/session'

/** The watches and other apps that may read plans and add sessions. */
export const fetchDevices = async (): Promise<Device[]> => apiClient.get('devices').json<Device[]>()

/** Removes a device, which signs it out. */
export const removeDevice = async (id: string): Promise<void> => {
  await apiClient.delete(`devices/${id}`)
}

/** The device that shows this code and waits to be allowed; 404 for none. */
export const fetchWaitingDevice = async (code: string): Promise<WaitingDevice> =>
  apiClient.get(`device-pairings/${encodeURIComponent(code)}`).json<WaitingDevice>()

/** Allows the waiting device, or refuses it. */
export const answerPairing = async (code: string, allow: boolean): Promise<void> => {
  // retry: 0 because a code works once: a repeat would find nobody waiting.
  await apiClient.post(`device-pairings/${encodeURIComponent(code)}`, { json: { allow }, retry: 0 })
}

const key = ['devices'] as const

export const deviceQueries = {
  all: () => key,
  list: () => queryOptions({ queryKey: [...key, 'list'], queryFn: signedInRead([], fetchDevices) }),
  waiting: (code: string) =>
    queryOptions({
      queryKey: [...key, 'waiting', code],
      queryFn: () => fetchWaitingDevice(code),
      // Codes live for minutes, and each wrong guess counts.
      staleTime: Infinity,
      gcTime: 0,
      retry: false,
    }),
}
