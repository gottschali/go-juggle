import {
  Anchor,
  Avatar,
  Button,
  FileInput,
  Group,
  Loader,
  Paper,
  Stack,
  Switch,
  Textarea,
  TextInput,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  profileQueries,
  saveProfile,
  setProfileVisibility,
  type ProfilePreferences,
  type ProfileSettings as Settings,
} from '../../api/profile'
import { ErrorAlert } from '../../components/ErrorAlert'
import { PropKindChips } from '../../components/PropPicker'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { requestDeviceLocationAccess } from '../../lib/deviceLocation'
import { publicProfileHref, trickHref } from '../../lib/routes'
import { useTranslation } from 'react-i18next'
import { noun } from '../../lib/noun'
import { loadingText, failedText } from '../../lib/translationText'

function signatureTrickID(link: string) {
  try {
    const url = new URL(link, window.location.origin)
    if (url.origin !== window.location.origin) return null
    return /^\/apps\/tricks\/([a-f0-9-]{36})\/?$/i.exec(url.pathname)?.[1] ?? null
  } catch {
    return null
  }
}

async function preparePicture(file: File): Promise<string> {
  if (file.size > 10 * 1024 * 1024) throw new Error('Choose an image under 10 MB.')
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not prepare the profile picture.')
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const picture = canvas.toDataURL('image/jpeg', 0.72)
    return picture.length <= 65536 ? picture : canvas.toDataURL('image/jpeg', 0.45)
  } finally {
    bitmap.close()
  }
}

function ProfileForm({ settings }: { settings: Settings }) {
  const { t } = useTranslation()
  const me = useCurrentUser().data
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<ProfilePreferences>(settings)
  const [signatureLink, setSignatureLink] = useState(
    settings.signatureTrickId ? window.location.origin + trickHref(settings.signatureTrickId) : '',
  )
  const [signatureError, setSignatureError] = useState(false)
  const [links, setLinks] = useState(settings.links.join('\n'))
  const hasUnsavedChanges =
    draft.bio !== settings.bio ||
    draft.pictureUrl !== settings.pictureUrl ||
    draft.currentProjects !== settings.currentProjects ||
    draft.shareMap !== settings.shareMap ||
    draft.autoLocation !== settings.autoLocation ||
    draft.showBadges !== settings.showBadges ||
    (draft.props ?? []).join() !== (settings.props ?? []).join() ||
    signatureLink.trim() !==
      (settings.signatureTrickId
        ? window.location.origin + trickHref(settings.signatureTrickId)
        : '') ||
    links !== settings.links.join('\n')
  const update = (patch: Partial<ProfilePreferences>) =>
    setDraft((current) => ({ ...current, ...patch }))
  const visibility = useMutation({
    mutationFn: setProfileVisibility,
    meta: { showsError: true },
    onSuccess: async (value) => {
      queryClient.setQueryData(profileQueries.settings().queryKey, value)
      await queryClient.invalidateQueries({ queryKey: profileQueries.all() })
    },
  })
  const picture = useMutation({
    mutationFn: preparePicture,
    meta: { showsError: true },
    onSuccess: (pictureUrl) => update({ pictureUrl }),
  })
  const locationAccess = useMutation({
    mutationFn: requestDeviceLocationAccess,
    meta: { showsError: true },
  })
  const save = useMutation({
    mutationFn: saveProfile,
    meta: { showsError: true },
    onSuccess: async (value) => {
      setDraft(value)
      setLinks(value.links.join('\n'))
      setSignatureLink(
        value.signatureTrickId ? window.location.origin + trickHref(value.signatureTrickId) : '',
      )
      queryClient.setQueryData(profileQueries.settings().queryKey, value)
      await queryClient.invalidateQueries({ queryKey: profileQueries.all() })
    },
  })

  return (
    <Paper p="md" radius="md">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (picture.isPending || save.isPending || visibility.isPending) return
          const path = signatureLink.trim()
          const match = path && signatureTrickID(path)
          setSignatureError(Boolean(path && !match))
          if (path && !match) return
          save.mutate({
            bio: draft.bio,
            pictureUrl: draft.pictureUrl,
            currentProjects: draft.currentProjects,
            shareMap: draft.shareMap,
            autoLocation: draft.autoLocation,
            showBadges: draft.showBadges,
            props: draft.props,
            signatureTrickId: match || null,
            links: [
              ...new Set(
                links
                  .split('\n')
                  .map((link) => link.trim())
                  .filter(Boolean),
              ),
            ],
          })
        }}
      >
        <Stack gap="sm">
          <Switch
            label={t('profile.settings.publicProfile')}
            description={
              me?.isGuest
                ? t('profile.settings.upgradeGuestAccount')
                : !settings.public && hasUnsavedChanges
                  ? t('profile.settings.saveProfileChanges')
                  : t('profile.settings.anyoneProfileURL')
            }
            disabled={
              me?.isGuest ||
              visibility.isPending ||
              save.isPending ||
              (!settings.public && (hasUnsavedChanges || picture.isPending))
            }
            checked={settings.public}
            onChange={(event) => visibility.mutate(event.currentTarget.checked)}
          />
          {visibility.isError && (
            <ErrorAlert
              error={visibility.error}
              title={failedText('change', t('profile.settings.profileVisibility'))}
            />
          )}
          {settings.public && me && (
            <Anchor component={Link} to={publicProfileHref(me.username)} size="sm">
              {t('profile.settings.viewPublicProfile')}
            </Anchor>
          )}
          <Textarea
            label={t('profile.settings.bio')}
            maxLength={2000}
            value={draft.bio}
            onChange={(e) => update({ bio: e.currentTarget.value })}
          />
          <PropKindChips
            label={t('profile.settings.yourProps')}
            description={t('profile.settings.yourPropsUse')}
            value={draft.props ?? []}
            onChange={(props) => update({ props })}
          />
          <Group align="end">
            <Avatar src={draft.pictureUrl || undefined} />
            <FileInput
              label={t('profile.settings.picture')}
              placeholder={t('common.chooseImage')}
              accept="image/jpeg,image/png,image/webp"
              value={null}
              disabled={picture.isPending}
              onChange={(file) => {
                if (file) picture.mutate(file)
              }}
            />
            {draft.pictureUrl && (
              <Button
                variant="subtle"
                disabled={picture.isPending}
                onClick={() => update({ pictureUrl: '' })}
              >
                {t('profile.settings.removePicture')}
              </Button>
            )}
          </Group>
          {picture.isError && (
            <ErrorAlert error={picture.error} title={t('profile.settings.prepareProfileFailed')} />
          )}
          <TextInput
            label={t('profile.signatureTrick')}
            description={t('profile.settings.pasteLinkGo')}
            value={signatureLink}
            error={signatureError ? t('profile.settings.enterGoJuggle') : undefined}
            onChange={(e) => {
              setSignatureLink(e.currentTarget.value)
              setSignatureError(false)
            }}
          />
          <Textarea
            label={t('profile.currentProjects')}
            maxLength={2000}
            value={draft.currentProjects}
            onChange={(e) => update({ currentProjects: e.currentTarget.value })}
          />
          <Textarea
            label={noun('link', 2, 'title')}
            description={t('profile.settings.uRLPerLine')}
            value={links}
            onChange={(e) => setLinks(e.currentTarget.value)}
          />
          <Switch
            label={t('profile.settings.addDeviceLocation')}
            description={t('profile.settings.turnAskBrowser')}
            checked={draft.autoLocation}
            disabled={locationAccess.isPending}
            onChange={(event) => {
              const enabled = event.currentTarget.checked
              update({ autoLocation: enabled })
              if (enabled) locationAccess.mutate()
              else locationAccess.reset()
            }}
          />
          {locationAccess.isError && (
            <ErrorAlert
              error={locationAccess.error}
              title={failedText('get', t('profile.settings.locationAccess'))}
            />
          )}
          <Switch
            label={t('profile.settings.sharePracticeMap')}
            description={t('profile.settings.visitorsSeeApproximate')}
            checked={draft.shareMap}
            onChange={(event) => update({ shareMap: event.currentTarget.checked })}
          />
          <Switch
            label={t('profile.settings.practiceBadges')}
            description={t('profile.settings.showAchievementsTheir')}
            checked={draft.showBadges}
            onChange={(event) => update({ showBadges: event.currentTarget.checked })}
          />
          {save.isError && (
            <ErrorAlert
              error={save.error}
              title={failedText('save', t('profile.settings.profile'))}
            />
          )}
          <Button
            type="submit"
            loading={save.isPending}
            disabled={picture.isPending || visibility.isPending}
            w="fit-content"
          >
            {t('profile.settings.saveProfile')}
          </Button>
        </Stack>
      </form>
    </Paper>
  )
}

export function ProfileSettings() {
  const { t } = useTranslation()
  const profile = useQuery(profileQueries.settings())
  if (profile.isError)
    return (
      <ErrorAlert
        error={profile.error}
        title={failedText('load', t('profile.settings.profileSettings'))}
      />
    )
  if (!profile.data)
    return <Loader aria-label={loadingText(t('profile.settings.profileSettings'))} />
  return <ProfileForm settings={profile.data} />
}
