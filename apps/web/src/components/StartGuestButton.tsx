import { Button, Tooltip, type ButtonProps } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { startGuest } from '../api/auth'
import { invalidateSession } from '../lib/invalidate'
import { useTranslation } from 'react-i18next'

/**
 * What a signed-out visitor gets where a signed-in user has an action to
 * take (make a list, save a trick): a button that starts a guest account,
 * kept in this browser until an email is added, so nobody has to sign up
 * first. The page then renders for the guest, with the real action in its
 * place; `onStarted` runs once it does, to carry on with what was asked.
 */
export function StartGuestButton({
  label,
  onStarted,
  ...buttonProps
}: {
  label: string
  onStarted?: () => void
} & Omit<ButtonProps, 'loading' | 'onClick' | 'children'>) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const start = useMutation({
    mutationFn: startGuest,
    onSuccess: () => {
      invalidateSession(queryClient)
      onStarted?.()
    },
    meta: { showsError: true },
  })
  return (
    <Tooltip
      label={t(
        'account.startWithoutAnAccountWhatYouMakeStaysIn',
        'Start without an account: what you make stays in this browser until you add an email',
      )}
    >
      <Button size="xs" {...buttonProps} onClick={() => start.mutate()} loading={start.isPending}>
        {label}
      </Button>
    </Tooltip>
  )
}
