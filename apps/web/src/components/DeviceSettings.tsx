import { Button, Group, Menu, Stack, Text } from '@mantine/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { deviceQueries, removeDevice } from '../api/devices'
import type { Device } from '../api/types'
import { dangerMenuItemProps } from '../colors'
import { DeleteIcon, SmartwatchIcon } from '../icons'
import { pairHref } from '../lib/routes'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { ErrorAlert } from './ErrorAlert'
import { MoreActionsMenu } from './MoreActionsMenu'

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' })

/**
 * The watches and other apps that may read the juggler's plans and add
 * sessions: the list, removing one, and the way to connect another.
 */
export function DeviceSettings() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const query = useQuery(deviceQueries.list())
  const [removing, setRemoving] = useState<Device | null>(null)
  return (
    <Stack gap="xs">
      {query.data?.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t('watch.devices.none')}
        </Text>
      ) : null}
      {query.data?.map((device) => (
        <Group key={device.id} justify="space-between" wrap="nowrap" gap="xs">
          <Group gap="xs" wrap="nowrap" miw={0}>
            <SmartwatchIcon size={18} aria-hidden />
            <Stack gap={0} miw={0}>
              <Text size="sm" truncate>
                {device.name}
              </Text>
              <Text size="xs" c="dimmed">
                {device.lastUsedAt
                  ? t('watch.devices.connectedLastUsed', {
                      date: day(device.createdAt),
                      used: day(device.lastUsedAt),
                    })
                  : t('watch.devices.connected', { date: day(device.createdAt) })}
              </Text>
            </Stack>
          </Group>
          <MoreActionsMenu label={device.name}>
            <Menu.Item
              {...dangerMenuItemProps}
              leftSection={<DeleteIcon size={14} />}
              onClick={() => setRemoving(device)}
            >
              {t('common.remove')}
            </Menu.Item>
          </MoreActionsMenu>
        </Group>
      ))}
      <Group>
        <Button
          component={Link}
          to={pairHref}
          variant="light"
          leftSection={<SmartwatchIcon size={16} aria-hidden />}
        >
          {t('watch.devices.connect')}
        </Button>
      </Group>
      <ErrorAlert error={query.error} />
      <DeleteConfirmModal
        opened={removing !== null}
        onClose={() => setRemoving(null)}
        verb="remove"
        what={removing?.name ?? ''}
        // It can be connected again.
        reversible
        onConfirm={async () => {
          if (!removing) return
          await removeDevice(removing.id)
          await queryClient.invalidateQueries({ queryKey: deviceQueries.all() })
        }}
      >
        <Text size="sm">{t('watch.devices.removeExplain')}</Text>
      </DeleteConfirmModal>
    </Stack>
  )
}
