import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { pushQueries, sendTestPush } from '../api/push'
import {
  currentSubscription,
  pushSupport,
  subscribe,
  unsubscribe,
  type PushSupport,
} from '../lib/push'
import i18next from 'i18next'

/**
 * Push notifications in this browser, as the settings show them:
 * `unavailable` when the server has no push key, `checking` while the
 * browser's subscription is looked up, else what `pushSupport` says, with
 * `available` split into `off` and `on`.
 */
export type PushStatus =
  | 'checking'
  | 'unavailable'
  | Exclude<PushSupport, 'available'>
  | 'off'
  | 'on'

export interface PushDevice {
  status: PushStatus
  /** Turning on or off, or sending a test, is under way. */
  pending: boolean
  /** Asks for permission and subscribes: call it from a click. */
  turnOn: () => void
  turnOff: () => void
  sendTest: () => void
  /** How many of the user's browsers took the last test; null before one. */
  testSent: number | null
}

/** This browser's push subscription, and turning it on and off (#224). */
export function usePushDevice(): PushDevice {
  const keyQuery = useQuery(pushQueries.key())
  // undefined while looking, null for none.
  const [subscription, setSubscription] = useState<PushSubscription | null | undefined>()
  useEffect(() => {
    let current = true
    currentSubscription()
      .catch(() => null)
      .then((s) => {
        if (current) setSubscription(s)
      })
    return () => {
      current = false
    }
  }, [])

  const turnOn = useMutation({
    mutationFn: () => subscribe(keyQuery.data!),
    meta: {
      errorTitle: i18next.t(
        'notifications.couldNotTurnOnNotifications',
        'Could not turn on notifications',
      ),
    },
    onSuccess: setSubscription,
  })
  const turnOff = useMutation({
    mutationFn: () => unsubscribe(subscription!),
    meta: {
      errorTitle: i18next.t(
        'notifications.couldNotTurnOffNotifications',
        'Could not turn off notifications',
      ),
    },
    onSuccess: () => setSubscription(null),
  })
  const test = useMutation({
    mutationFn: sendTestPush,
    meta: {
      errorTitle: i18next.t(
        'notifications.couldNotSendATestNotification',
        'Could not send a test notification',
      ),
    },
  })

  const support = pushSupport()
  let status: PushStatus
  if (keyQuery.isPending) status = 'checking'
  else if (!keyQuery.data) status = 'unavailable'
  else if (support !== 'available') status = support
  else if (subscription === undefined) status = 'checking'
  else status = subscription ? 'on' : 'off'

  return {
    status,
    pending: turnOn.isPending || turnOff.isPending || test.isPending,
    turnOn: () => turnOn.mutate(),
    turnOff: () => turnOff.mutate(),
    sendTest: () => test.mutate(),
    testSent: test.data ?? null,
  }
}
