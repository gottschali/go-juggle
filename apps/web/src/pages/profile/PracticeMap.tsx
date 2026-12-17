import 'leaflet/dist/leaflet.css'
import '../../components/PlzMap.css'
import { Anchor, Stack, Text, Title } from '@mantine/core'
import { latLng, latLngBounds } from 'leaflet'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CircleMarker,
  MapContainer,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import { formatSessionDateTime } from '../../lib/practiceSession'
import type { PracticeMapPoint } from '../../api/profile'
import type { EdgePin } from '../../api/edge'
import { sessionHref } from '../../lib/routes'
import { useTranslation } from 'react-i18next'
import { listParts, capitalizeFirst } from '../../lib/translationText'

type Point = PracticeMapPoint & {
  sessionId?: string
  startedAt?: string
  note?: string
  mapTag?: string
  linkUrl?: string
}

function PinPicker({ onPick }: { onPick: (point: PracticeMapPoint) => void }) {
  useMapEvents({
    click: ({ latlng }) => {
      const { lat, lng } = latlng.wrap()
      onPick({ latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) })
    },
  })
  return null
}

function PracticePins({
  points,
  extra,
  editing,
}: {
  points: Point[]
  /** Other pins to keep in view, such as imported events. */
  extra: PracticeMapPoint[]
  editing: boolean
}) {
  const { t } = useTranslation()
  const map = useMap()
  const [zoom, setZoom] = useState(map.getZoom())
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) })
  useEffect(() => {
    const shown = [...points, ...extra]
    if (!editing && shown.length > 0) {
      map.fitBounds(latLngBounds(shown.map(({ latitude, longitude }) => [latitude, longitude])), {
        padding: [24, 24],
        maxZoom: 13,
      })
    }
  }, [editing, extra, map, points])

  // Group pins that overlap at this zoom. Exact matches stay together as
  // the user zooms in, so every session remains reachable from its popup.
  const groups = new Map<string, Point[]>()
  for (const point of points) {
    const pixel = map.project([point.latitude, point.longitude], zoom)
    const key = `${Math.round(pixel.x / 22)},${Math.round(pixel.y / 22)}`
    const group = groups.get(key)
    if (group) group.push(point)
    else groups.set(key, [point])
  }

  return [...groups.entries()].map(([key, group]) => {
    const first = group[0]
    const sessions = group.filter((point) => point.sessionId && point.startedAt)
    return (
      <CircleMarker
        key={key}
        center={[first.latitude, first.longitude]}
        radius={group.length > 1 ? 11 : 7}
        interactive={sessions.length > 0}
      >
        {group.length > 1 && sessions.length > 0 && (
          <Tooltip direction="top">
            {t('profile.map.lengthSessions', { length: sessions.length })}
          </Tooltip>
        )}
        {sessions.length > 0 && (
          <Popup>
            <Stack gap="xs" mah={210} style={{ overflowY: 'auto' }}>
              {sessions.map((session) => (
                <Stack key={session.sessionId} gap={4}>
                  <Anchor component={Link} to={sessionHref(session.sessionId!)}>
                    {formatSessionDateTime(session.startedAt!)}
                  </Anchor>
                  {session.mapTag && (
                    <Text size="sm" fw={500}>
                      {session.mapTag}
                    </Text>
                  )}
                  {session.linkUrl && (
                    <Anchor href={session.linkUrl} target="_blank" rel="noreferrer" size="sm">
                      {t('common.viewPhotoVideo')}
                    </Anchor>
                  )}
                  {session.note && (
                    <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                      {session.note}
                    </Text>
                  )}
                </Stack>
              ))}
            </Stack>
          </Popup>
        )}
      </CircleMarker>
    )
  })
}

const noPins: EdgePin[] = []

function EdgePins({ pins }: { pins: EdgePin[] }) {
  const { t } = useTranslation()
  return pins.map((pin) => (
    <CircleMarker
      key={pin.eventId}
      center={[pin.latitude, pin.longitude]}
      radius={6}
      className={pin.approximate ? 'edge-pin edge-pin-approximate' : 'edge-pin'}
    >
      <Popup>
        <Stack gap={2}>
          <Anchor
            href={`https://jugglingedge.com/event.php?EventID=${pin.eventId}`}
            target="_blank"
            rel="noreferrer"
          >
            {pin.title}
          </Anchor>
          {pin.startDate && <Text size="sm">{pin.startDate}</Text>}
          <Text size="sm" c="dimmed">
            {listParts([
              t('profile.map.jugglingEdgeRole', { role: pin.role }),
              pin.approximate && t('profile.map.approximatePlace'),
            ])}
          </Text>
        </Stack>
      </Popup>
    </CircleMarker>
  ))
}

export default function PracticeMap({
  points,
  edgePins = noPins,
  onPick,
  nearby,
}: {
  points: Point[]
  /** The user's imported Juggling Edge events, drawn apart from their sessions. */
  edgePins?: EdgePin[]
  onPick?: (point: PracticeMapPoint) => void
  nearby?: PracticeMapPoint
}) {
  const { t } = useTranslation()
  const first = points[0] ?? edgePins[0]
  // Leaflet reads the initial view once. Keep the user's view as they add or remove a pin.
  const [initialBounds] = useState(() =>
    onPick && !first && nearby
      ? latLng(nearby.latitude, nearby.longitude).toBounds(500_000)
      : undefined,
  )
  return (
    <Stack gap="xs">
      <Title order={4}>
        {onPick ? t('profile.map.placePin') : capitalizeFirst(t('profile.practiceMap'))}
      </Title>
      <div className="plz-map-wrapper">
        <MapContainer
          bounds={initialBounds}
          center={initialBounds ? undefined : first ? [first.latitude, first.longitude] : [20, 0]}
          zoom={initialBounds ? undefined : first ? 8 : 2}
          style={{ height: 'min(50vh, 400px)', width: '100%' }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {onPick && <PinPicker onPick={onPick} />}
          <PracticePins points={points} extra={edgePins} editing={Boolean(onPick)} />
          <EdgePins pins={edgePins} />
        </MapContainer>
      </div>
    </Stack>
  )
}
