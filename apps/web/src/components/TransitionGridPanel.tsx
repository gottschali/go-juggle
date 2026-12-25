import { Alert, Anchor, Group, Paper, Stack, Switch, Text } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { fetchSiteswapInfo, siteswapQueries } from '../api/siteswap'
import { JugglingLoader } from './JugglingLoader'
import { PropsHeightInputs } from './PropsHeightInputs'
import { StateDiagramVisualizer } from './StateDiagramVisualizer'
import { dangerColor } from '../colors'
import { Trans, useTranslation } from 'react-i18next'
import { failedText } from '../lib/translationText'

export default function TransitionGridPanel() {
  const { t } = useTranslation()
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
    ...siteswapQueries.diagramGrid(propsNumber, heightNumber),
    enabled: hasValidInputs,
  })

  const rawQuery = useQuery({
    ...siteswapQueries.diagram(propsNumber, heightNumber),
    enabled: hasValidInputs && showRaw,
  })

  const trimmedPattern = debouncedPattern.trim()
  const infoQuery = useQuery({
    ...siteswapQueries.info(trimmedPattern),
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
    ...siteswapQueries.diagramPath(trimmedPattern, grid?.height ?? 0),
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
          label={t('siteswap.showRawASCII')}
          checked={showRaw}
          onChange={(event) => setShowRaw(event.currentTarget.checked)}
        />
      </Group>

      {gridQuery.isLoading ? <JugglingLoader message={t('siteswap.generatingDiagram')} /> : null}

      {gridQuery.error instanceof Error ? (
        <Alert color={dangerColor} title={failedText('generate', t('siteswap.diagramNoun'))}>
          {gridQuery.error.message}
        </Alert>
      ) : null}

      {showRaw ? (
        rawQuery.data ? (
          <Paper radius="md" p="sm">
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

      <Text size="xs" c="dimmed">
        <Trans i18nKey="siteswap.diagramCredit">
          This layout is inspired by{' '}
          <Anchor
            href="https://github.com/oisincar/siteswap-diagram"
            target="_blank"
            rel="noreferrer"
            inherit
          >
            siteswap-diagram
          </Anchor>{' '}
          by oisincar. For n the maximum height and k the number of props, Go Juggle optimized its
          O(n!) state generation to O(n choose k), one step per state.
        </Trans>
      </Text>
    </Stack>
  )
}
