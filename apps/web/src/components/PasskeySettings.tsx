import {
  ActionIcon,
  Button,
  Group,
  Menu,
  Modal,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { addPasskey, authQueries, deletePasskey, renamePasskey } from '../api/auth'
import type { Passkey } from '../api/types'
import { dangerMenuItemProps } from '../colors'
import { DeleteIcon, EditIcon, MoreIcon, PasskeyIcon } from '../icons'
import { PasskeyCancelled, passkeysSupported, signalAcceptedPasskeys } from '../lib/passkeys'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { ErrorAlert } from './ErrorAlert'

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' })

/**
 * An account's passkeys: the list, adding one, renaming and removing them.
 * For an account, not a guest, who makes its first passkey by signing up
 * (`UpgradeForm`).
 */
export function PasskeySettings() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const query = useQuery(authQueries.passkeys())
  const [renaming, setRenaming] = useState<Passkey | null>(null)
  const [removing, setRemoving] = useState<Passkey | null>(null)
  const refresh = () => queryClient.invalidateQueries({ queryKey: authQueries.passkeys().queryKey })

  // The password manager forgets passkeys the server no longer has.
  const list = query.data
  useEffect(() => {
    if (list)
      void signalAcceptedPasskeys(
        list.rpId,
        list.userId,
        list.passkeys.map((p) => p.credentialId),
      )
  }, [list])

  const add = useMutation({
    mutationFn: async () => {
      try {
        return await addPasskey()
      } catch (err) {
        if (err instanceof PasskeyCancelled) return null
        throw err
      }
    },
    onSuccess: refresh,
    meta: { showsError: true },
  })

  return (
    <Stack gap="xs">
      <Title order={6}>{t('account.passkeys.title')}</Title>
      {list && list.passkeys.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t('account.passkeys.none')}
        </Text>
      ) : null}
      {list?.passkeys.map((passkey) => (
        <Group key={passkey.id} justify="space-between" wrap="nowrap" gap="xs">
          <Group gap="xs" wrap="nowrap" miw={0}>
            <PasskeyIcon size={18} aria-hidden />
            <Stack gap={0} miw={0}>
              <Text size="sm" truncate>
                {passkey.name}
              </Text>
              <Text size="xs" c="dimmed">
                {passkey.lastUsedAt
                  ? t('account.passkeys.addedLastUsed', {
                      date: day(passkey.createdAt),
                      used: day(passkey.lastUsedAt),
                    })
                  : t('account.passkeys.added', { date: day(passkey.createdAt) })}
              </Text>
            </Stack>
          </Group>
          <Menu position="bottom-end" withinPortal>
            <Tooltip label={t('common.moreActions')}>
              <Menu.Target>
                <ActionIcon aria-label={t('common.actionsLabel', { label: passkey.name })}>
                  <MoreIcon size={16} />
                </ActionIcon>
              </Menu.Target>
            </Tooltip>
            <Menu.Dropdown>
              <Menu.Item leftSection={<EditIcon size={14} />} onClick={() => setRenaming(passkey)}>
                {t('account.passkeys.rename')}
              </Menu.Item>
              <Menu.Item
                {...dangerMenuItemProps}
                leftSection={<DeleteIcon size={14} />}
                onClick={() => setRemoving(passkey)}
              >
                {t('common.remove')}
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Group>
      ))}
      {passkeysSupported() ? (
        <Group>
          <Button
            variant="light"
            leftSection={<PasskeyIcon size={16} aria-hidden />}
            loading={add.isPending}
            onClick={() => add.mutate()}
          >
            {t('account.passkeys.add')}
          </Button>
        </Group>
      ) : null}
      <ErrorAlert error={add.error ?? query.error} />
      <RenamePasskeyModal
        // A fresh form for each passkey, starting from its name.
        key={renaming?.id}
        passkey={renaming}
        onClose={() => setRenaming(null)}
        onDone={refresh}
      />
      <DeleteConfirmModal
        opened={removing !== null}
        onClose={() => setRemoving(null)}
        verb="remove"
        what={t('account.passkeys.removeWhat', { name: removing?.name ?? '' })}
        onConfirm={async () => {
          if (!removing) return
          await deletePasskey(removing.id)
          await refresh()
        }}
      >
        <Text size="sm">{t('account.passkeys.removeExplain')}</Text>
      </DeleteConfirmModal>
    </Stack>
  )
}

function RenamePasskeyModal({
  passkey,
  onClose,
  onDone,
}: {
  passkey: Passkey | null
  onClose: () => void
  onDone: () => Promise<unknown>
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(passkey?.name ?? '')
  const rename = useMutation({
    mutationFn: () => renamePasskey(passkey!.id, name.trim()),
    onSuccess: async () => {
      await onDone()
      onClose()
    },
    meta: { showsError: true },
  })
  return (
    <Modal opened={passkey !== null} onClose={onClose} title={t('account.passkeys.renameTitle')}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          rename.mutate()
        }}
      >
        <Stack gap="sm">
          <TextInput
            label={t('common.name')}
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            maxLength={64}
            data-autofocus
          />
          <ErrorAlert error={rename.error} />
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={!name.trim()} loading={rename.isPending}>
              {t('common.save')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}
