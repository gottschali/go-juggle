import {
  Button,
  CloseButton,
  Group,
  Loader,
  Modal,
  Stack,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { createPastPracticeSession } from '../api/practice'
import { profileQueries, type PracticeMapPoint } from '../api/profile'
import { AddIcon, PlzIcon } from '../icons'
import { invalidateSessionEnd } from '../lib/invalidate'
import { fromLocalInput, sessionTimesProblem, toLocalInput } from '../lib/practiceSession'
import { sessionHref } from '../lib/routes'
import { uuidv7 } from '../lib/uuid'
import { ErrorAlert } from './ErrorAlert'
import { useTranslation } from 'react-i18next'

const PracticeMap = lazy(() => import('../pages/profile/PracticeMap'))

/** Records a completed practice session, including visits without individual trick logs. */
export function PastSessionModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [id] = useState(uuidv7)
  const [openedAt] = useState(() => new Date())
  const latest = toLocalInput(openedAt.toISOString())
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [location, setLocation] = useState('')
  const [note, setNote] = useState('')
  const [mapTag, setMapTag] = useState('')
  const [showMap, setShowMap] = useState(false)
  const [pin, setPin] = useState<PracticeMapPoint>()
  const locations = useQuery({ ...profileQueries.map(), enabled: showMap })
  const startedAt = fromLocalInput(start)
  const endedAt = fromLocalInput(end)
  const problem = start && end ? sessionTimesProblem(startedAt, endedAt, openedAt) : null

  const changeStart = (value: string) => {
    setStart(value)
    const time = fromLocalInput(value).getTime()
    if (!end && time < openedAt.getTime()) {
      const defaultEnd = new Date(Math.min(time + 2 * 60 * 60 * 1000, openedAt.getTime()))
      setEnd(toLocalInput(defaultEnd.toISOString()))
    }
  }

  const save = useMutation({
    mutationFn: () =>
      createPastPracticeSession({
        id,
        startedAt: startedAt.toISOString(),
        endedAt: endedAt.toISOString(),
        location: location.trim() || undefined,
        note: note.trim() || undefined,
        mapTag: mapTag.trim() || undefined,
        ...pin,
      }),
    onSuccess: (session) => {
      invalidateSessionEnd(queryClient)
      onClose()
      navigate(sessionHref(session.id))
    },
    meta: { showsError: true, startsGuest: true },
  })

  return (
    <Modal
      opened
      onClose={onClose}
      title={t('logs.addAPastSession', 'Add a past session')}
      size="lg"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (start && end && !problem && !save.isPending) save.mutate()
        }}
      >
        <Stack gap="sm">
          <Group grow align="flex-start">
            <TextInput
              type="datetime-local"
              label={t('logs.started', 'Started')}
              required
              max={latest}
              value={start}
              onChange={(event) => changeStart(event.currentTarget.value)}
            />
            <TextInput
              type="datetime-local"
              label={t('logs.ended', 'Ended')}
              required
              max={latest}
              value={end}
              onChange={(event) => setEnd(event.currentTarget.value)}
              error={problem}
            />
          </Group>
          <TextInput
            label={t('shared.location', 'Location')}
            value={location}
            onChange={(e) => setLocation(e.currentTarget.value)}
          />
          <Textarea
            label={t('shared.notes', 'Notes')}
            value={note}
            onChange={(e) => setNote(e.currentTarget.value)}
            autosize
            minRows={2}
          />
          <TextInput
            label={t('logs.mapTag', 'Map tag')}
            placeholder={t('logs.conventions', 'Conventions')}
            maxLength={80}
            value={mapTag}
            onChange={(e) => setMapTag(e.currentTarget.value)}
          />
          {showMap ? (
            <Stack gap="xs">
              <Text size="sm">
                {t('logs.selectWhereTheSessionTookPlace', 'Select where the session took place.')}
              </Text>
              {locations.isLoading ? (
                <Loader aria-label={t('logs.loadingPinPicker', 'Loading pin picker')} />
              ) : (
                <Suspense
                  fallback={
                    <Loader aria-label={t('logs.loadingPinPicker', 'Loading pin picker')} />
                  }
                >
                  <PracticeMap
                    points={pin ? [pin] : []}
                    onPick={setPin}
                    nearby={locations.data?.[0]}
                  />
                </Suspense>
              )}
              {pin && (
                <Group gap="xs">
                  <Text size="sm">
                    {pin.latitude.toFixed(4)}, {pin.longitude.toFixed(4)}
                  </Text>
                  <Tooltip label={t('logs.removePin', 'Remove pin')}>
                    <CloseButton
                      aria-label={t('logs.removePin', 'Remove pin')}
                      onClick={() => setPin(undefined)}
                    />
                  </Tooltip>
                </Group>
              )}
            </Stack>
          ) : (
            <Button
              variant="light"
              leftSection={<PlzIcon size={16} />}
              onClick={() => setShowMap(true)}
              w="fit-content"
            >
              {t('logs.addMapPin', 'Add map pin')}
            </Button>
          )}
          <ErrorAlert
            error={save.error}
            title={t('logs.couldNotSaveTheSession', 'Could not save the session')}
          />
          <Group justify="flex-end">
            <Button variant="subtle" onClick={onClose}>
              {t('common:cancel', 'Cancel')}
            </Button>
            <Button
              type="submit"
              loading={save.isPending}
              disabled={!start || !end || Boolean(problem)}
            >
              {t('logs.saveSession', 'Save session')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}

export function AddPastSessionButton() {
  const { t } = useTranslation()
  const [opened, setOpened] = useState(false)
  return (
    <>
      <Button
        size="xs"
        variant="light"
        leftSection={<AddIcon size={14} />}
        onClick={() => setOpened(true)}
      >
        {t('logs.addAPastSession', 'Add a past session')}
      </Button>
      {opened && <PastSessionModal onClose={() => setOpened(false)} />}
    </>
  )
}
