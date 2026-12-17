import 'leaflet/dist/leaflet.css'
import './PlzMap.css'
import { Stack, Text } from '@mantine/core'
import L from 'leaflet'
import { useEffect } from 'react'
import { Circle, MapContainer, Marker, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet'
import type { PlzEntry } from '../lib/plzData'
import type { LatLon } from '../lib/plzGeo'
import type { SiteswapChallenge } from '../hooks/useSiteswapChallenge'
import { ChallengeStatusCell } from './SiteswapChallenge'
import { CantonFlag, TownCoat } from './PlzFlags'
import { SiteswapLink } from './SiteswapLink'
import { mapFilterColor } from '../colors'
import { Trans, useTranslation } from 'react-i18next'

const SWITZERLAND_CENTER: [number, number] = [46.8, 8.2]
const SWITZERLAND_ZOOM = 8

// L.Icon.Default resolves its PNGs relative to the stylesheet and breaks
// under bundlers, so markers are pure-CSS divIcons instead.
const markerOptions = {
  className: 'plz-marker',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
  popupAnchor: [0, -9],
  tooltipAnchor: [0, -9],
} satisfies L.DivIconOptions

const ballIcon = L.divIcon({ ...markerOptions, html: '<div class="plz-marker-ball"></div>' })
const doneIcon = L.divIcon({ ...markerOptions, html: '<div class="plz-marker-done">✓</div>' })
const partialIcon = L.divIcon({ ...markerOptions, html: '<div class="plz-marker-partial"></div>' })
const icons = { open: ballIcon, partial: partialIcon, done: doneIcon }

/** Fly to an active location filter, or restore the country view. */
function FlyToFilter({ center }: { center: LatLon | null }) {
  const map = useMap()
  useEffect(() => {
    if (center) {
      map.flyTo([center.lat, center.lon], 10)
    } else {
      map.setView(SWITZERLAND_CENTER, SWITZERLAND_ZOOM)
    }
  }, [center, map])
  return null
}

interface PlzMapProps {
  entries: PlzEntry[]
  challenge: SiteswapChallenge
  filterCenter: LatLon | null
  radiusKm: number
}

export default function PlzMap({ entries, challenge, filterCenter, radiusKm }: PlzMapProps) {
  const { t } = useTranslation()
  return (
    <div className="plz-map-wrapper">
      <MapContainer
        center={SWITZERLAND_CENTER}
        zoom={SWITZERLAND_ZOOM}
        style={{ height: 'min(70vh, 560px)', width: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FlyToFilter center={filterCenter} />
        {filterCenter ? (
          <Circle
            center={[filterCenter.lat, filterCenter.lon]}
            radius={radiusKm * 1000}
            pathOptions={{ color: mapFilterColor, fillOpacity: 0.05 }}
          />
        ) : null}
        {entries
          .filter((entry) => entry.lat !== null && entry.lon !== null)
          .map((entry) => {
            return (
              <Marker
                key={entry.plz}
                position={[entry.lat!, entry.lon!]}
                icon={icons[challenge.status(entry.plz)]}
              >
                <Tooltip>
                  {t('plz.plzTownCantonBalls', '{{plz}} {{town}} ({{canton}}), {{balls}} balls', {
                    plz: entry.plz,
                    town: entry.town,
                    canton: entry.canton,
                    balls: entry.balls,
                  })}
                </Tooltip>
                <Popup>
                  <Stack gap={6} miw={200}>
                    <Text fw={600} size="sm" component="div">
                      <TownCoat plz={entry.plz} size={20} /> {entry.plz} {entry.town}{' '}
                      <CantonFlag canton={entry.canton} size={14} />
                    </Text>
                    <Text size="sm" component="div">
                      <Trans
                        i18nKey={
                          entry.siteswap !== entry.plz
                            ? 'shared.plzMapNormalizedPatternAndBalls'
                            : 'shared.plzMapPatternAndBalls'
                        }
                        values={{
                          pattern: entry.plz,
                          normalized: entry.siteswap,
                          balls: entry.balls,
                        }}
                        components={{
                          link: <SiteswapLink pattern={entry.plz} />,
                          normalizedLink: <SiteswapLink pattern={entry.siteswap} />,
                        }}
                      />
                    </Text>
                    {challenge.list ? (
                      <ChallengeStatusCell entryKey={entry.plz} challenge={challenge} />
                    ) : null}
                  </Stack>
                </Popup>
              </Marker>
            )
          })}
      </MapContainer>
    </div>
  )
}
