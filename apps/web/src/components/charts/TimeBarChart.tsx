import '@mantine/charts/styles.layer.css'
import { BarChart } from '@mantine/charts'
import { Paper, SegmentedControl, Stack, Table, Text } from '@mantine/core'
import { useState } from 'react'
import { timeSeriesColor } from '../../colors'
import { useTranslation } from 'react-i18next'

export interface TimePoint {
  t: Date
  value: number
}

interface TimeBarChartProps {
  data: TimePoint[]
  /** What a value counts, e.g. "sign-ups"; used in the tooltip and table. */
  valueLabel: string
  /** How a point's time reads, e.g. "Week of 5 Oct". */
  formatTime: (t: Date) => string
  height?: number
}

/** The x axis's tick labels: a day and month, which @mantine/charts spaces out itself. */
const tickFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })

/**
 * One series over time as columns, drawn with @mantine/charts (meant to
 * also chart practice progress later). Columns grow from a zero baseline
 * with rounded tops, in the app's primary color; axes and grid stay
 * recessive. Hovering a column shows its value; a table view gives the
 * same numbers without the chart.
 */
export function TimeBarChart({ data, valueLabel, formatTime, height = 220 }: TimeBarChartProps) {
  const { t } = useTranslation()
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const rows = data.map((p) => ({ t: p.t.getTime(), value: p.value }))
  const max = Math.max(1, ...data.map((p) => p.value))

  return (
    <Stack gap={4}>
      <SegmentedControl
        size="xs"
        value={view}
        onChange={(v) => setView(v as 'chart' | 'table')}
        data={[
          { value: 'chart', label: t('shared.chart', 'Chart') },
          { value: 'table', label: t('shared.table', 'Table') },
        ]}
        style={{ alignSelf: 'flex-end' }}
      />
      {view === 'chart' ? (
        <BarChart
          h={height}
          data={rows}
          dataKey="t"
          series={[{ name: 'value', label: valueLabel, color: timeSeriesColor }]}
          tickLine="none"
          gridAxis="x"
          maxBarWidth={24}
          barProps={{ radius: [4, 4, 0, 0] }}
          xAxisProps={{ tickFormatter: (t: number) => tickFormat.format(t), minTickGap: 16 }}
          yAxisProps={{ allowDecimals: false, domain: [0, max], width: 36 }}
          valueFormatter={(v) => v.toLocaleString()}
          tooltipAnimationDuration={100}
          tooltipProps={{
            content: ({ label, payload }) => {
              const value = payload?.[0]?.value
              if (typeof label !== 'number' || typeof value !== 'number') return null
              return (
                <Paper px="xs" py={4} shadow="sm" role="status">
                  <Text size="xs" c="dimmed">
                    {formatTime(new Date(label))}
                  </Text>
                  <Text size="sm" fw={600}>
                    {value.toLocaleString()} {valueLabel}
                  </Text>
                </Paper>
              )
            },
          }}
        />
      ) : (
        <Table.ScrollContainer minWidth={240} mah={height + 40}>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('shared.when', 'When')}</Table.Th>
                <Table.Th ta="right">{valueLabel}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {[...data].reverse().map((p) => (
                <Table.Tr key={p.t.getTime()}>
                  <Table.Td>{formatTime(p.t)}</Table.Td>
                  <Table.Td ta="right">{p.value.toLocaleString()}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
    </Stack>
  )
}
