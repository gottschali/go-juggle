import 'leaflet/dist/leaflet.css'
import './PlzMap.css'
import './MountainMap.css'
import { Anchor, Stack, Text } from '@mantine/core'
import L from 'leaflet'
import { MapContainer, Marker, Popup, TileLayer, Tooltip } from 'react-leaflet'
import { imageCredit, type MountainEntry } from '../lib/mountainData'
import { MountainThumbnail } from './MountainThumbnail'
import { SiteswapLink } from './SiteswapLink'

const SWITZERLAND_CENTER: [number, number] = [46.8, 8.2]
const SWITZERLAND_ZOOM = 8

// A pure-CSS summit marker (see PlzMap for why not L.Icon.Default).
const summitIcon = L.divIcon({
  className: 'plz-marker',
  html: '<div class="mountain-marker"></div>',
  iconSize: [18, 16],
  iconAnchor: [9, 16],
  popupAnchor: [0, -16],
  tooltipAnchor: [0, -16],
})

export default function MountainMap({ entries }: { entries: MountainEntry[] }) {
  return (
    <div className="plz-map-wrapper">
      <MapContainer
        center={SWITZERLAND_CENTER}
        zoom={SWITZERLAND_ZOOM}
        style={{ height: 'min(60vh, 480px)', width: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {entries
          .filter((entry) => entry.lat !== null && entry.lon !== null)
          .map((entry) => (
            <Marker key={entry.name} position={[entry.lat!, entry.lon!]} icon={summitIcon}>
              <Tooltip>
                {entry.name}, {entry.height} m
              </Tooltip>
              <Popup>
                <Stack gap={6} miw={200}>
                  <MountainThumbnail entry={entry} height={110} />
                  <Text fw={600} size="sm">
                    {entry.article ? (
                      <Anchor href={entry.article} target="_blank" rel="noopener noreferrer">
                        {entry.name}
                      </Anchor>
                    ) : (
                      entry.name
                    )}
                  </Text>
                  <Text size="sm" component="div">
                    <SiteswapLink pattern={entry.height}>{entry.height}</SiteswapLink> m
                    {entry.siteswap !== entry.height ? (
                      <>
                        {' '}
                        (normalized{' '}
                        <SiteswapLink pattern={entry.siteswap}>{entry.siteswap}</SiteswapLink>)
                      </>
                    ) : null}
                    , {entry.balls} balls
                  </Text>
                  {imageCredit(entry) ? (
                    <Text size="xs" c="dimmed">
                      Picture: {imageCredit(entry)}
                    </Text>
                  ) : null}
                </Stack>
              </Popup>
            </Marker>
          ))}
      </MapContainer>
    </div>
  )
}
