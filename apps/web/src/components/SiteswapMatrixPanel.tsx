import {
  Button,
  Group,
  NumberInput,
  SegmentedControl,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core'
import { PropsBallPicker } from './PropsBallPicker'
import { SiteswapLink } from './SiteswapLink'
import { useMemo, useState } from 'react'
import type { MatrixMode } from '../lib/siteswapMatrix'
import {
  BLOCKED,
  SELECTED,
  buildMatrix,
  cellStateAt,
  createSelection,
  formatSiteswap,
  isSelectable,
  toggleCell,
} from '../lib/siteswapMatrix'
import { throwToChar } from '../lib/siteswapNotation'
import classes from './SiteswapMatrixPanel.module.css'
import { DeleteIcon } from '../icons'
import { useNumberDraft } from '../hooks/useNumberDraft'
import { useUrlState } from '../lib/urlState'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

const cellDataState = (selectable: boolean, state: ReturnType<typeof cellStateAt>) => {
  if (!selectable) return 'invalid'
  if (state === SELECTED) return 'selected'
  if (state !== 0) return 'blocked'
  return 'empty'
}

const modeHelp: Record<MatrixMode, string> = {
  pattern: 'Cells show throw heights. Pick one per row and column to build a siteswap.',
  get permutation() {
    return i18next.t(
      'ui.cellsShowTheValuesReducedModuloThePeriod',
      "Cells show the values reduced modulo the period (Probert's validity check).",
    )
  },
}

export default function SiteswapMatrixPanel() {
  const { t } = useTranslation()
  // In the address, so back and a link come back to the same matrix.
  const [ballCount, setBallCount] = useUrlState('matrixProps')
  const [balls, setBalls] = useNumberDraft(
    ballCount,
    (n) => void setBallCount(n),
    (n) => Number.isInteger(n) && n >= 0 && n <= 35,
  )
  const [periodCount, setPeriodCount] = useUrlState('matrixPeriod')
  const [period, setPeriod] = useNumberDraft(
    periodCount,
    (n) => void setPeriodCount(n),
    (n) => Number.isInteger(n) && n >= 1 && n <= 12,
  )
  const [mode, setMode] = useUrlState('matrixMode')

  const safePeriod = periodCount
  const safeBalls = ballCount

  // The juggling pattern is always read from the real throw heights; the view
  // mode only changes how each cell is displayed, never the selected siteswap.
  const patternMatrix = useMemo(
    () => buildMatrix(safePeriod, safeBalls, 'pattern'),
    [safePeriod, safeBalls],
  )
  const displayMatrix = useMemo(
    () =>
      mode === 'permutation' ? buildMatrix(safePeriod, safeBalls, 'permutation') : patternMatrix,
    [mode, patternMatrix, safePeriod, safeBalls],
  )

  const [selection, setSelection] = useState(() => createSelection(safePeriod))

  // Resize (and clear) the selection when the period changes, adjusting state
  // during render rather than in an effect (React's recommended pattern).
  const [trackedPeriod, setTrackedPeriod] = useState(safePeriod)
  if (safePeriod !== trackedPeriod) {
    setTrackedPeriod(safePeriod)
    setSelection(createSelection(safePeriod))
  }

  const siteswap = formatSiteswap(selection, patternMatrix)

  return (
    <Stack gap="md">
      <Group align="flex-end" gap="sm">
        <PropsBallPicker
          mode="input"
          label={t('shared.balls', 'Balls')}
          min={0}
          max={35}
          value={balls}
          onChange={setBalls}
          w={100}
        />
        <NumberInput
          label={t('shared.period', 'Period')}
          min={1}
          max={12}
          value={period}
          onChange={setPeriod}
          w={100}
        />
        <SegmentedControl
          value={mode}
          onChange={(value) => void setMode(value as MatrixMode)}
          data={[
            { label: t('ui.heights', 'Heights'), value: 'pattern' },
            { label: t('ui.permutationTest', 'Permutation test'), value: 'permutation' },
          ]}
        />
        <Button
          variant="default"
          leftSection={<DeleteIcon size={16} />}
          onClick={() => setSelection(createSelection(safePeriod))}
        >
          {t('common:clear', 'Clear')}
        </Button>
      </Group>

      <Text size="xs" c="dimmed">
        {modeHelp[mode]}
      </Text>

      <div
        className={classes.matrix}
        role="group"
        aria-label={t('ui.siteswapMatrix', 'Siteswap matrix')}
        style={{
          gridTemplateColumns: `repeat(${patternMatrix.length}, 2.5rem)`,
        }}
      >
        {patternMatrix.map((rowValues, row) =>
          rowValues.map((height, col) => {
            const selectable = isSelectable(height)
            const state = cellStateAt(selection, row, col)
            const shown = displayMatrix[row][col]
            return (
              <UnstyledButton
                key={`${row}-${col}`}
                component="button"
                className={classes.cell}
                data-state={cellDataState(selectable, state)}
                disabled={!selectable || state === BLOCKED}
                aria-pressed={state === SELECTED}
                aria-label={t(
                  'ui.rowColumnColValueShown',
                  'Row {{row}}, column {{col}}, value {{shown}}',
                  { row: row + 1, col: col + 1, shown },
                )}
                onClick={() => setSelection((current) => toggleCell(current, row, col))}
              >
                {selectable ? throwToChar(shown) : shown}
              </UnstyledButton>
            )
          }),
        )}
      </div>

      {siteswap && (
        <Group gap="xs">
          <Text size="sm" c="dimmed">
            {t('ui.selectedSiteswap', 'Selected siteswap:')}
          </Text>
          <SiteswapLink pattern={siteswap}>
            <Text span fw={700}>
              {siteswap}
            </Text>
          </SiteswapLink>
        </Group>
      )}
    </Stack>
  )
}
