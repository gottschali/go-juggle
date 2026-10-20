import 'uplot/dist/uPlot.min.css'
import { Box, SegmentedControl, Stack, Table, Text, useComputedColorScheme } from '@mantine/core'
import { useElementSize } from '@mantine/hooks'
import { useEffect, useRef, useState } from 'react'
import uPlot from 'uplot'
import classes from './TimeBarChart.module.css'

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

/** A CSS variable's value, so canvas drawing follows the Mantine theme. */
const cssVar = (el: Element, name: string) => getComputedStyle(el).getPropertyValue(name).trim()

/**
 * One series over time as columns, drawn with uPlot (small and fast; meant
 * to also chart practice progress later). Columns grow from a zero
 * baseline with rounded tops, in the theme's primary color; axes and grid
 * stay recessive. Hovering a column shows its value; a table view gives
 * the same numbers without the chart.
 */
export function TimeBarChart({ data, valueLabel, formatTime, height = 220 }: TimeBarChartProps) {
  const { ref: sizeRef, width } = useElementSize()
  const plotRef = useRef<HTMLDivElement>(null)
  const scheme = useComputedColorScheme('light')
  const [hover, setHover] = useState<{ index: number; left: number; top: number } | null>(null)
  const [view, setView] = useState<'chart' | 'table'>('chart')

  useEffect(() => {
    const el = plotRef.current
    if (!el || width === 0 || view !== 'chart') return
    const bar = cssVar(el, '--mantine-primary-color-filled')
    const text = cssVar(el, '--mantine-color-dimmed')
    const grid = cssVar(el, '--mantine-color-default-border')
    const axis: uPlot.Axis = {
      stroke: text,
      grid: { stroke: grid, width: 1 },
      ticks: { show: false },
      font: '11px system-ui, sans-serif',
    }
    const plot = new uPlot(
      {
        width,
        height,
        legend: { show: false },
        cursor: { y: false, points: { show: false }, drag: { x: false, y: false } },
        scales: { x: { time: true }, y: { range: (_u, _min, max) => [0, Math.max(1, max)] } },
        axes: [
          { ...axis, grid: { show: false } },
          {
            ...axis,
            size: 36,
            values: (_u, ticks) =>
              ticks.map((v) => (Number.isInteger(v) ? v.toLocaleString() : '')),
          },
        ],
        series: [
          {},
          {
            label: valueLabel,
            fill: bar,
            stroke: bar,
            width: 0,
            paths: uPlot.paths.bars!({ size: [0.7, 24], radius: [0.25, 0], gap: 2 }),
            points: { show: false },
          },
        ],
        hooks: {
          setCursor: [
            (u) => {
              const index = u.cursor.idx
              if (index == null || u.cursor.left == null || u.cursor.left < 0) {
                setHover(null)
                return
              }
              const value = u.data[1][index] ?? 0
              setHover({
                index,
                left: u.valToPos(u.data[0][index], 'x'),
                top: u.valToPos(value, 'y'),
              })
            },
          ],
        },
      },
      [data.map((p) => p.t.getTime() / 1000), data.map((p) => p.value)],
      el,
    )
    return () => plot.destroy()
  }, [data, width, height, valueLabel, scheme, view])

  const hovered = hover ? data[hover.index] : null
  return (
    <Stack gap={4}>
      <SegmentedControl
        size="xs"
        value={view}
        onChange={(v) => setView(v as 'chart' | 'table')}
        data={[
          { value: 'chart', label: 'Chart' },
          { value: 'table', label: 'Table' },
        ]}
        style={{ alignSelf: 'flex-end' }}
      />
      {view === 'chart' ? (
        <Box ref={sizeRef} className={classes.wrapper} onMouseLeave={() => setHover(null)}>
          <div ref={plotRef} />
          {hovered && hover ? (
            <div
              className={classes.tooltip}
              // Centred over the column, but kept inside the chart near its edges.
              style={{
                left: hover.left,
                top: hover.top,
                translate: hover.left < 80 ? '0 0' : hover.left > width - 80 ? '-100% 0' : '-50% 0',
              }}
              role="status"
            >
              <Text size="xs" c="dimmed">
                {formatTime(hovered.t)}
              </Text>
              <Text size="sm" fw={600}>
                {hovered.value.toLocaleString()} {valueLabel}
              </Text>
            </div>
          ) : null}
        </Box>
      ) : (
        <Table.ScrollContainer minWidth={240} mah={height + 40}>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>When</Table.Th>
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
