import { queryOptions } from '@tanstack/react-query'
import { apiClient } from './client'
import type { components } from './schema'

/** A browser's subscription as the server keeps it: PushSubscription.toJSON() and an id. */
export type PushSubscriptionInput = components['schemas']['PushSubscriptionBody']

/** The server's VAPID key to subscribe with, or null when it cannot push. */
export const fetchPushKey = async (): Promise<string | null> =>
  (await apiClient.get('push/key').json<components['schemas']['PushKeyBody']>()).publicKey

/** Pushes notifications to this browser from now on, or renews its subscription. */
export const savePushSubscription = async (subscription: PushSubscriptionInput): Promise<void> => {
  await apiClient.put('push/subscriptions', { json: subscription })
}

/** Stops pushing to the browser with this endpoint. */
export const deletePushSubscription = async (endpoint: string): Promise<void> => {
  await apiClient.delete('push/subscriptions', { searchParams: { endpoint } })
}

/** Pushes a test notification to each of the user's browsers; how many took it. */
export const sendTestPush = async (): Promise<number> =>
  (await apiClient.post('push/test').json<components['schemas']['PushTestBody']>()).sent

const key = ['push'] as const

export const pushQueries = {
  all: () => key,
  // The key changes only with the server's configuration.
  key: () =>
    queryOptions({ queryKey: [...key, 'key'], queryFn: fetchPushKey, staleTime: Infinity }),
}
