import { Alert, Group, Paper, Stack, Switch, Text } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import {
  fetchDiagram,
  fetchDiagramGrid,
  fetchDiagramPath,
  fetchSiteswapInfo,
} from '../api/siteswap'
import { JugglingLoader } from './JugglingLoader'
import { PropsHeightInputs } from './PropsHeightInputs'
import { StateDiagramVisualizer } from './StateDiagramVisualizer'
import { dangerColor } from '../colors'

export function SiteswapDiagramPanel() {
  const [propsValue, setPropsValue] = useState<number | string>(3)
  const [heightValue, setHeightValue] = useState<number | string>(5)
  const [pattern, setPattern] = useState('531')
  const [showRaw, setShowRaw] = useState(false)

  const [debouncedProps] = useDebouncedValue(propsValue, 350)
  const [debouncedHeight] = useDebouncedValue(heightValue, 350)
  const [debouncedPattern] = useDebouncedValue(pattern, 350)

  const propsNumber = Number(debouncedProps)
  const heightNumber = Number(debouncedHeight)
  const hasValidInputs =
    Number.isFinite(propsNumber) &&
    Number.isFinite(heightNumber) &&
    propsNumber >= 1 &&
    heightNumber >= 0

  const gridQuery = useQuery({
    queryKey: ['siteswap-diagram-grid', propsNumber, heightNumber],
    queryFn: () => fetchDiagramGrid(propsNumber, heightNumber),
    enabled: hasValidInputs,
  })

  const rawQuery = useQuery({
    queryKey: ['siteswap-diagram', propsNumber, heightNumber],
    queryFn: () => fetchDiagram(propsNumber, heightNumber),
    enabled: hasValidInputs && showRaw,
  })

  const trimmedPattern = debouncedPattern.trim()
  const infoQuery = useQuery({
    queryKey: ['siteswap-info', trimmedPattern],
    queryFn: () => fetchSiteswapInfo(trimmedPattern),
    enabled: trimmedPattern.length > 0,
  })

  const grid = gridQuery.data
  const info = infoQuery.data
  const canHighlight =
    !!grid &&
    !!info &&
    info.valid === true &&
    info.props === grid.props &&
    (info.max_height ?? 0) <= grid.height &&
    trimmedPattern.length > 0

  const pathQuery = useQuery({
    queryKey: ['siteswap-diagram-path', trimmedPattern, grid?.height],
    queryFn: () => fetchDiagramPath(trimmedPattern, grid!.height),
    enabled: canHighlight,
  })

  return (
    <Stack gap="sm">
      <PropsHeightInputs
        propsValue={propsValue}
        heightValue={heightValue}
        onPropsChange={setPropsValue}
        onHeightChange={setHeightValue}
      />

      <Group justify="flex-end">
        <Switch
          label="Show raw ASCII"
          checked={showRaw}
          onChange={(event) => setShowRaw(event.currentTarget.checked)}
        />
      </Group>

      {gridQuery.isLoading ? <JugglingLoader message="Generating diagram…" /> : null}

      {gridQuery.error instanceof Error ? (
        <Alert color={dangerColor} title="Unable to generate diagram">
          {gridQuery.error.message}
        </Alert>
      ) : null}

      {showRaw ? (
        rawQuery.data ? (
          <Paper withBorder radius="md" p="sm">
            <Text
              component="pre"
              style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'monospace' }}
            >
              {rawQuery.data.diagram}
            </Text>
          </Paper>
        ) : null
      ) : grid ? (
        <StateDiagramVisualizer
          key={`${grid.props}-${grid.height}`}
          grid={grid}
          pattern={pattern}
          onPatternChange={setPattern}
          patternInfo={info}
          path={canHighlight ? pathQuery.data : undefined}
          pathError={canHighlight && pathQuery.isError}
          fetchInfo={fetchSiteswapInfo}
        />
      ) : null}
    </Stack>
  )
}
