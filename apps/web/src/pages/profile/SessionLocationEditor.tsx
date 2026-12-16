import {
  Button,
  CloseButton,
  Group,
  Loader,
  Modal,
  NumberInput,
  Stack,
  Tooltip,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useState } from 'react'
import { profileQueries, setSessionCoordinates, type PracticeMapPoint } from '../../api/profile'
import { ErrorAlert } from '../../components/ErrorAlert'
import { deviceLocation } from '../../lib/deviceLocation'
import { useTranslation } from 'react-i18next'

const PracticeMap = lazy(() => import('./PracticeMap'))

function LocationForm({
  sessionId,
  point,
  nearby,
  onClose,
}: {
  sessionId: string
  point?: PracticeMapPoint
  nearby?: PracticeMapPoint
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [latitude, setLatitude] = useState<number | string>(point?.latitude ?? '')
  const [longitude, setLongitude] = useState<number | string>(point?.longitude ?? '')
  const select = (value: PracticeMapPoint) => {
    setLatitude(value.latitude)
    setLongitude(value.longitude)
  }
  const locate = useMutation({
    mutationFn: deviceLocation,
    meta: { showsError: true },
    onSuccess: select,
  })
  const save = useMutation({
    mutationFn: (value: PracticeMapPoint | null) => setSessionCoordinates(sessionId, value),
    meta: { showsError: true },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: profileQueries.all() })
      onClose()
    },
  })
  const valid =
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  const draft = valid ? { latitude, longitude } : null
  return (
    <Stack>
      <Suspense fallback={<Loader aria-label={t('logs.loadingPinPicker', 'Loading pin picker')} />}>
        <PracticeMap points={draft ? [draft] : []} onPick={select} nearby={nearby} />
      </Suspense>
      <Group grow>
        <NumberInput
          label={t('logs.latitude', 'Latitude')}
          value={latitude}
          onChange={setLatitude}
          min={-90}
          max={90}
        />
        <NumberInput
          label={t('logs.longitude', 'Longitude')}
          value={longitude}
          onChange={setLongitude}
          min={-180}
          max={180}
        />
      </Group>
      <Group>
        <Button variant="light" loading={locate.isPending} onClick={() => locate.mutate()}>
          {t('logs.useDeviceLocation', 'Use device location')}
        </Button>
        <Button disabled={!draft} loading={save.isPending} onClick={() => save.mutate(draft)}>
          {t('logs.savePin', 'Save pin')}
        </Button>
        {point && (
          <Tooltip label={t('logs.removePin', 'Remove pin')}>
            <CloseButton
              aria-label={t('logs.removePin', 'Remove pin')}
              disabled={save.isPending}
              onClick={() => save.mutate(null)}
            />
          </Tooltip>
        )}
      </Group>
      {locate.isError && (
        <ErrorAlert
          error={locate.error}
          title={t('logs.couldNotGetDeviceLocation', 'Could not get device location')}
        />
      )}
      {save.isError && (
        <ErrorAlert
          error={save.error}
          title={t('logs.couldNotSaveSessionLocation', 'Could not save session location')}
        />
      )}
    </Stack>
  )
}

export function SessionLocationEditor({
  sessionId,
  onClose,
}: {
  sessionId: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const points = useQuery(profileQueries.map())
  return (
    <Modal opened onClose={onClose} title={t('logs.sessionMapPin', 'Session map pin')} size="lg">
      {points.isError ? (
        <ErrorAlert
          error={points.error}
          title={t('logs.couldNotLoadSessionLocation', 'Could not load session location')}
        />
      ) : points.data ? (
        <LocationForm
          sessionId={sessionId}
          point={points.data.find((p) => p.sessionId === sessionId)}
          nearby={points.data[0]}
          onClose={onClose}
        />
      ) : (
        <Loader aria-label={t('logs.loadingSessionLocation', 'Loading session location')} />
      )}
    </Modal>
  )
}
