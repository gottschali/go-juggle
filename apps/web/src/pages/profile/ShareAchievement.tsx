import { Anchor, Button, Modal, Radio, Stack, Text } from '@mantine/core'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { createAchievementShare, type AchievementCandidate } from '../../api/achievements'
import { ShareIcon } from '../../icons'
import { ErrorAlert } from '../../components/ErrorAlert'
import { ShareButton } from '../../components/ShareButton'
import { achievementText, achievementTitle } from '../../lib/achievementText'
import { achievementHref } from '../../lib/routes'

export function ShareAchievement({
  candidates,
  onOpen,
  onClose,
}: {
  candidates: AchievementCandidate[]
  onOpen: () => void
  onClose: () => void
}) {
  const [opened, setOpened] = useState(false)
  const [publishing, setPublishing] = useState(false)

  return (
    <>
      <Button
        size="xs"
        variant="light"
        leftSection={<ShareIcon size={14} />}
        onClick={() => {
          setOpened(true)
          onOpen()
        }}
      >
        Share
      </Button>
      <Modal
        opened={opened}
        title="Share achievement"
        zIndex={450}
        closeOnClickOutside={!publishing}
        closeOnEscape={!publishing}
        withCloseButton={!publishing}
        onClose={() => {
          setOpened(false)
          onClose()
        }}
      >
        {opened && <AchievementShareForm candidates={candidates} onPending={setPublishing} />}
      </Modal>
    </>
  )
}

export function AchievementShareForm({
  candidates,
  onPending,
}: {
  candidates: AchievementCandidate[]
  onPending: (pending: boolean) => void
}) {
  const [selected, setSelected] = useState('0')
  const candidate = candidates[Number(selected)]
  const share = useMutation({
    mutationFn: createAchievementShare,
    meta: { showsError: true },
    onMutate: () => onPending(true),
    onSettled: () => onPending(false),
  })
  const url = share.data
    ? new URL(achievementHref(share.data.token), window.location.origin).href
    : null

  return (
    <Stack>
      {!url && candidates.length > 1 ? (
        <Radio.Group label="Achievement" value={selected} onChange={setSelected}>
          <Stack gap="xs" mt="xs">
            {candidates.map((event, index) => (
              <Radio
                key={index}
                value={String(index)}
                label={`${achievementTitle(event.content)} ${achievementText(event.content)}`}
              />
            ))}
          </Stack>
        </Radio.Group>
      ) : (
        <Text>{achievementText(candidate.content)}</Text>
      )}
      {url ? (
        <>
          <ShareButton
            label="Share link"
            size={14}
            content={() => ({
              title: achievementTitle(candidate.content),
              text: `${achievementTitle(candidate.content)} ${achievementText(candidate.content)}`,
              url,
            })}
          />
          <Anchor href={url} size="sm">
            Open shared achievement
          </Anchor>
        </>
      ) : (
        <>
          <Text size="sm" c="dimmed">
            Anyone with the link can view the achievement.
          </Text>
          {share.isError && <ErrorAlert error={share.error} title="Could not create share link" />}
          <Button loading={share.isPending} onClick={() => share.mutate(candidate)}>
            Create share link
          </Button>
        </>
      )}
    </Stack>
  )
}
