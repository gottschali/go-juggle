import { ActionIcon, Autocomplete, Group, NumberInput } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { RemoveIcon } from '../icons'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { geoAdminSearchUrl, parseGeoAdminResults, type GeoLocation } from '../lib/plzGeo'
import { neutralColor } from '../colors'

export interface LocationFilterValue {
  label: string
  center: { lat: number; lon: number }
}

async function searchLocations(query: string): Promise<GeoLocation[]> {
  const response = await fetch(geoAdminSearchUrl(query))
  if (!response.ok) return []
  return parseGeoAdminResults(await response.json())
}

interface PlzLocationFilterProps {
  value: LocationFilterValue | null
  onChange: (value: LocationFilterValue | null) => void
  radiusKm: number
  onRadiusChange: (radiusKm: number) => void
}

/** Filter the PLZ list to a radius around a Swiss place, geocoded via geo.admin.ch. */
export function PlzLocationFilter({
  value,
  onChange,
  radiusKm,
  onRadiusChange,
}: PlzLocationFilterProps) {
  const [input, setInput] = useState('')
  const [debounced] = useDebouncedValue(input, 300)

  const query = useQuery({
    queryKey: ['geoadmin-locations', debounced],
    queryFn: () => searchLocations(debounced),
    enabled: debounced.trim().length >= 2,
  })

  const suggestions = query.data ?? []
  // labels double as option values, so they must be unique
  const options = [...new Set(suggestions.map((s) => s.label))]

  const submit = (label: string) => {
    const match = suggestions.find((s) => s.label === label)
    if (match) {
      onChange({ label: match.label, center: { lat: match.lat, lon: match.lon } })
    }
  }

  return (
    <Group gap="xs" wrap="nowrap">
      <Autocomplete
        placeholder="Near a place, e.g. Bern"
        aria-label="Filter by location"
        value={value ? value.label : input}
        data={options}
        onChange={(next) => {
          if (value) onChange(null)
          setInput(next)
        }}
        onOptionSubmit={submit}
        w={220}
      />
      <NumberInput
        aria-label="Radius in km"
        value={radiusKm}
        onChange={(next) => {
          if (typeof next === 'number' && next > 0) onRadiusChange(next)
        }}
        min={1}
        max={300}
        step={5}
        suffix=" km"
        w={100}
      />
      {value ? (
        <ActionIcon
          variant="subtle"
          color={neutralColor}
          aria-label="Clear location filter"
          onClick={() => {
            setInput('')
            onChange(null)
          }}
        >
          <RemoveIcon size={16} />
        </ActionIcon>
      ) : null}
    </Group>
  )
}
