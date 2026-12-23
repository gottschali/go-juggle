import { useMutation } from '@tanstack/react-query'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { User } from '../api/types'
import { PasskeyCancelled, passkeyAutofillAvailable } from '../lib/passkeys'

type PasskeyLogin = (opts: {
  mediation?: CredentialMediationRequirement
  signal?: AbortSignal
}) => Promise<User>

/**
 * Logging in with a passkey: `start` opens the browser's prompt, and with
 * `autofill` the email field offers the user's passkeys too (conditional
 * mediation), waiting until one is picked. The button aborts the waiting
 * autofill first, since a browser asks for one passkey at a time, and arms
 * it again once done. Closing the prompt is no error.
 */
export function usePasskeyLogin({
  login,
  onSuccess,
  autofill = false,
}: {
  login: PasskeyLogin
  onSuccess: (user: User) => void
  autofill?: boolean
}) {
  const waiting = useRef<AbortController | null>(null)
  const [armed, setArmed] = useState(0)
  const [autofillError, setAutofillError] = useState<unknown>(null)
  const waitForAutofill = useEffectEvent((signal: AbortSignal) =>
    login({ mediation: 'conditional', signal }),
  )
  const loggedIn = useEffectEvent((user: User) => onSuccess(user))

  const mutation = useMutation({
    mutationFn: async () => {
      waiting.current?.abort()
      setAutofillError(null)
      try {
        return await login({})
      } catch (err) {
        if (err instanceof PasskeyCancelled) return null
        throw err
      } finally {
        setArmed((n) => n + 1)
      }
    },
    onSuccess: (user) => {
      if (user) onSuccess(user)
    },
    meta: { showsError: true },
  })

  useEffect(() => {
    if (!autofill) return
    const controller = new AbortController()
    waiting.current = controller
    passkeyAutofillAvailable()
      .then((available) =>
        available && !controller.signal.aborted ? waitForAutofill(controller.signal) : null,
      )
      .then(
        (user) => {
          if (user) loggedIn(user)
        },
        (err) => {
          if (!controller.signal.aborted && !(err instanceof PasskeyCancelled))
            setAutofillError(err)
        },
      )
    return () => controller.abort()
  }, [autofill, armed])

  return {
    start: () => mutation.mutate(),
    isPending: mutation.isPending,
    error: mutation.error ?? autofillError,
    reset: () => {
      mutation.reset()
      setAutofillError(null)
    },
  }
}
