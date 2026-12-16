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

type Visibility = ListFields['visibility']

const visibilityNotes: Record<Visibility, string> = {
  get private() {
    return i18next.t('list.onlyYouCanSeeThisList', 'Only you can see this list.')
  },
  get shared() {
    return i18next.t(
      'list.anyoneWithTheListsLinkCanSeeItAndHowFar',
      "Anyone with the list's link can see it and how far along its goals are, but it is listed nowhere.",
    )
  },
  get public() {
    return i18next.t(
      'list.anyoneCanFindSaveOrCopyThisListYourGoals',
      'Anyone can find, save, or copy this list. Your goals are hidden.',
    )
  },
}

const visibilityTooltips: Record<Visibility, string> = {
  get private() {
    return i18next.t('list.privateOnlyYouCanSeeIt', 'Private: only you can see it')
  },
  get shared() {
    return i18next.t(
      'list.sharedByLinkAnyoneWithTheLinkCanSeeIt',
      'Shared by link: anyone with the link can see it',
    )
  },
  get public() {
    return i18next.t(
      'list.publicListedForEveryoneToFindSaveAndCopy',
      'Public: listed for everyone to find, save and copy',
    )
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
          {t('common:share', 'Share')}
        </Button>
      </Tooltip>
      <Modal
        opened={opened}
        onClose={close}
        title={t('list.shareName', 'Share "{{name}}"', { name: list.name })}
      >
        <Stack gap="sm">
          <Stack gap={2}>
            <Text size="sm" fw={500}>
              {t('list.whoCanSeeIt', 'Who can see it')}
            </Text>
            <SegmentedControl
              size="xs"
              value={visibility}
              onChange={(next) => setVisibility.mutate(next as Visibility)}
              disabled={setVisibility.isPending}
              data={[
                { value: 'private', label: t('shared.private', 'Private') },
                {
                  value: 'shared',
                  label: t('list.sharedByLink', 'Shared by link'),
                  disabled: isGuest || hasPrivateHeader,
                },
                {
                  value: 'public',
                  label: t('shared.public', 'Public'),
                  disabled: isGuest || hasPrivateHeader,
                },
              ]}
            />
            <Text size="xs" c="dimmed">
              {hasPrivateHeader
                ? t(
                    'list.removeTheHeaderImageBeforeSharingThis',
                    'Remove the header image before sharing this list.',
                  )
                : visibility === 'private' && isGuest
                  ? t(
                      'list.onlyYouCanSeeThisListAddAnEmailToYour',
                      'Only you can see this list. Add an email to your account to share or publish lists.',
                    )
                  : visibilityNotes[visibility]}
            </Text>
          </Stack>
          <Stack gap={2}>
            <Group gap="xs" wrap="nowrap" align="flex-end">
              <TextInput
                label={t('shared.link', 'Link')}
                aria-label={t('list.linkToTheList', 'Link to the list')}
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
                    {copied ? t('shared.copied', 'Copied') : t('common:copy', 'Copy')}
                  </Button>
                )}
              </CopyButton>
              {visibility !== 'private' && typeof navigator.share === 'function' ? (
                <ShareButton
                  size={16}
                  content={() => ({
                    title: list.name,
                    text: t(
                      'list.myJugglingListNameOnGoJuggle',
                      'My juggling list "{{name}}" on Go Juggle',
                      { name: list.name },
                    ),
                    url,
                  })}
                />
              ) : null}
            </Group>
            {visibility === 'private' ? (
              <Text size="xs" c="dimmed">
                {t(
                  'list.theLinkOnlyOpensForYouWhileTheListIs',
                  'The link only opens for you while the list is private.',
                )}
              </Text>
            ) : null}
          </Stack>
          <ErrorAlert
            error={setVisibility.error}
            title={t(
              'list.couldNotChangeWhoCanSeeTheList',
              'Could not change who can see the list',
            )}
          />
        </Stack>
      </Modal>
    </>
  )
}
