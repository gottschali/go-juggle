import {
  Button,
  CopyButton,
  Group,
  Modal,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { updateList, listQueries, type ListFields } from '../api/lists'
import type { TrickList } from '../api/types'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { useIsGuest } from '../hooks/useIsGuest'
import { CopyIcon, DoneIcon, PrivateIcon, PublicIcon } from '../icons'
import { sharedColor } from '../colors'
import { listHref } from '../lib/routes'
import { ErrorAlert } from './ErrorAlert'
import { ShareButton } from './ShareButton'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'
import { noun } from '../lib/noun'
import { failedText } from '../lib/translationText'

type Visibility = ListFields['visibility']

const visibilityNotes: Record<Visibility, string> = {
  get private() {
    return i18next.t('common.onlyYouCanSee', { noun: noun('list') })
  },
  get shared() {
    return i18next.t('lists.anyoneListsLink')
  },
  get public() {
    return i18next.t('lists.anyoneFindSave')
  },
}

const visibilityTooltips: Record<Visibility, string> = {
  get private() {
    return i18next.t('lists.share.privateSee')
  },
  get shared() {
    return i18next.t('lists.share.sharedLinkAnyone')
  },
  get public() {
    return i18next.t('lists.publicListedEveryone')
  },
}

/**
 * Who can see one of your lists, and its link, in one place, the way a
 * document's Share button works: the button shows the current visibility,
 * and opens a dialog to change it and to copy the link. Replaces a
 * visibility badge beside a separate share icon; a link to a private list
 * only opens for you, so the link and the visibility belong together.
 */
export function ListShareButton({ list }: { list: TrickList }) {
  const { t } = useTranslation()
  const [opened, { open, close }] = useDisclosure()
  const isGuest = useIsGuest()
  const isAdmin = useCurrentUser().data?.isAdmin
  const hasPrivateHeader = Boolean(list.headerImageUrl && !isAdmin)
  const queryClient = useQueryClient()
  const visibility = list.visibility as Visibility
  const url = window.location.origin + listHref(list.id)
  const setVisibility = useMutation({
    mutationFn: (next: Visibility) => updateList(list.id, { visibility: next }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: listQueries.all() }),
  })

  return (
    <>
      <Tooltip label={visibilityTooltips[visibility]}>
        <Button
          size="xs"
          variant={visibility === 'private' ? 'light' : 'filled'}
          color={visibility === 'private' ? undefined : sharedColor}
          leftSection={
            visibility === 'private' ? <PrivateIcon size={14} /> : <PublicIcon size={14} />
          }
          onClick={open}
        >
          {t('common.share')}
        </Button>
      </Tooltip>
      <Modal opened={opened} onClose={close} title={t('lists.share.name', { name: list.name })}>
        <Stack gap="sm">
          <Stack gap={2}>
            <Text size="sm" fw={500}>
              {t('lists.share.see')}
            </Text>
            <SegmentedControl
              size="xs"
              value={visibility}
              onChange={(next) => setVisibility.mutate(next as Visibility)}
              disabled={setVisibility.isPending}
              data={[
                { value: 'private', label: t('common.private') },
                {
                  value: 'shared',
                  label: t('lists.sharedLink'),
                  disabled: isGuest || hasPrivateHeader,
                },
                {
                  value: 'public',
                  label: t('common.public'),
                  disabled: isGuest || hasPrivateHeader,
                },
              ]}
            />
            <Text size="xs" c="dimmed">
              {hasPrivateHeader
                ? t('lists.share.removeHeaderImage')
                : visibility === 'private' && isGuest
                  ? t('lists.seeListAdd')
                  : visibilityNotes[visibility]}
            </Text>
          </Stack>
          <Stack gap={2}>
            <Group gap="xs" wrap="nowrap" align="flex-end">
              <TextInput
                label={noun('link', 1, 'title')}
                aria-label={t('lists.share.linkList')}
                value={url}
                readOnly
                flex={1}
                onFocus={(event) => event.currentTarget.select()}
              />
              <CopyButton value={url}>
                {({ copied, copy }) => (
                  <Button
                    variant="default"
                    leftSection={copied ? <DoneIcon size={14} /> : <CopyIcon size={14} />}
                    onClick={copy}
                  >
                    {copied ? t('common.copied') : t('lists.copy')}
                  </Button>
                )}
              </CopyButton>
              {visibility !== 'private' && typeof navigator.share === 'function' ? (
                <ShareButton
                  size={16}
                  content={() => ({
                    title: list.name,
                    text: t('lists.share.jugglingListName', { name: list.name }),
                    url,
                  })}
                />
              ) : null}
            </Group>
            {visibility === 'private' ? (
              <Text size="xs" c="dimmed">
                {t('lists.share.linkOpensWhile')}
              </Text>
            ) : null}
          </Stack>
          <ErrorAlert
            error={setVisibility.error}
            title={failedText('change', t('lists.share.whoCanSee'))}
          />
        </Stack>
      </Modal>
    </>
  )
}
