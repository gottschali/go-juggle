import { ActionIcon, Menu, Tooltip } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '../api/client'
import { experimentalColor } from '../colors'
import { AccountIcon, AdminIcon, DebugIcon, GuestIcon } from '../icons'
import { invalidateSession } from '../lib/invalidate'
import { useTranslation } from 'react-i18next'

type DevAccount = 'admin' | 'example' | 'guest'

/**
 * The development build's tools in the header: switching the browser to a
 * seeded account (the admin, or the one with the example tricks and lists)
 * or to a new guest. The server does the switch (`/dev/switch-account`,
 * only there with `GOJUGGLE_DEV=1`, as `make run` sets), so the seeded
 * passwords stay out of the frontend. App.tsx loads this only when
 * `import.meta.env.DEV`, so a production build leaves it out.
 */
export default function DevAccountMenu() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const switchTo = useMutation({
    mutationFn: (as: DevAccount) => apiClient.post('dev/switch-account', { json: { as } }),
    onSuccess: () => invalidateSession(queryClient),
    meta: { showsError: true, errorTitle: t('dev.accounts.failed') },
  })
  const items = [
    { as: 'admin', label: t('dev.accounts.admin'), Icon: AdminIcon },
    { as: 'example', label: t('dev.accounts.example'), Icon: AccountIcon },
    { as: 'guest', label: t('dev.accounts.guest'), Icon: GuestIcon },
  ] as const
  return (
    <Menu position="bottom-end" withinPortal>
      <Tooltip label={t('dev.tools')}>
        <Menu.Target>
          <ActionIcon
            color={experimentalColor}
            aria-label={t('dev.tools')}
            loading={switchTo.isPending}
          >
            <DebugIcon size={20} />
          </ActionIcon>
        </Menu.Target>
      </Tooltip>
      <Menu.Dropdown>
        <Menu.Label>{t('dev.accounts.switch')}</Menu.Label>
        {items.map(({ as, label, Icon }) => (
          <Menu.Item
            key={as}
            leftSection={<Icon size={16} aria-hidden />}
            onClick={() => switchTo.mutate(as)}
          >
            {label}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  )
}
