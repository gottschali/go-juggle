import { Table, Text } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { passTable, type PassCell } from '../lib/passTable'

/**
 * What each juggler of a passing pattern throws on each beat: S for a self,
 * P with the catcher's letter for a pass. Read off the analysis's juggler
 * rows (`SiteswapInfo.rows`); `JugglerRows` shows those rows themselves.
 * Not the passing interface, which says what lands on one juggler's beats.
 */
export function PassTable({ rows }: { rows: readonly (readonly string[])[] }) {
  const { t } = useTranslation()
  const table = passTable(rows)
  const beats = Math.max(...table.map((row) => row.cells.length))
  return (
    <Table withRowBorders={false} verticalSpacing={4} horizontalSpacing="sm" w="auto" fz="md">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>{t('siteswap.passTable.beat')}</Table.Th>
          {Array.from({ length: beats }, (_, i) => (
            <Table.Th key={i} ta="center">
              {i + 1}
            </Table.Th>
          ))}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {table.map((row) => (
          <Table.Tr key={row.juggler}>
            <Table.Th scope="row">{row.juggler}</Table.Th>
            {row.cells.map((cell, i) => (
              <Table.Td key={i} ta="center">
                <Cell cell={cell} />
              </Table.Td>
            ))}
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  )
}

function Cell({ cell }: { cell: PassCell }) {
  const { t } = useTranslation()
  switch (cell.kind) {
    case 'pass':
      return (
        <Text span inherit aria-label={t('siteswap.passTable.passTo', { juggler: cell.to })}>
          P<sub aria-hidden>{cell.to}</sub>
        </Text>
      )
    case 'self':
      return (
        <Text span inherit aria-label={t('siteswap.passTable.self')}>
          S
        </Text>
      )
    case 'empty':
      return (
        <Text span inherit c="dimmed" aria-label={t('siteswap.passTable.empty')}>
          0
        </Text>
      )
  }
}
