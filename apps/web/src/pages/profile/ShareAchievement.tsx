import { Anchor, Button, Stack } from '@mantine/core'
import { useMutation } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { createAchievementShare, type AchievementCandidate } from '../../api/achievements'
import { ShareIcon } from '../../icons'
import { ErrorAlert } from '../../components/ErrorAlert'
import { achievementShareText, achievementTitle } from '../../lib/achievementText'
import { achievementHref } from '../../lib/routes'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

export function ShareAchievement({
  candidate,
  label = i18next.t('common:share', 'Share'),
}: {
  candidate: AchievementCandidate
  label?: string
}) {
  const { t } = useTranslation()
  const link = useRef<string | undefined>(undefined)
  const [fallbackLink, setFallbackLink] = useState<string>()
  const [copied, setCopied] = useState(false)
  const share = useMutation({
    meta: { showsError: true },
    mutationFn: async () => {
      if (!link.current) {
        const { token } = await createAchievementShare(candidate)
        link.current = new URL(achievementHref(token), window.location.origin).href
      }
      const url = link.current
      const text = achievementShareText(candidate.content)
      setFallbackLink(undefined)
      if (typeof navigator.share === 'function') {
        try {
          await navigator.share({ title: achievementTitle(candidate.content), text, url })
          return
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return
        }
      }
      try {
        await navigator.clipboard.writeText(`${text}\n${url}`)
        setCopied(true)
      } catch {
        setFallbackLink(url)
      }
    },
  })

  return (
    <Stack gap="xs" align="flex-start">
      <Button
        variant="light"
        leftSection={<ShareIcon size={16} />}
        loading={share.isPending}
        onClick={() => share.mutate()}
      >
        {copied ? t('shared.copied2', 'Copied!') : label}
      </Button>
      {fallbackLink && (
        <Anchor href={fallbackLink} size="sm">
          {t('profile.openSharedAchievement', 'Open shared achievement')}
        </Anchor>
      )}
      {share.isError && (
        <ErrorAlert
          error={share.error}
          title={t('profile.couldNotShareAchievement', 'Could not share achievement')}
        />
      )}
    </Stack>
  )
}
