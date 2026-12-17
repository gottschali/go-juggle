import { Group, Stack, Table, Text, Title, Tooltip } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { siteswapQueries } from '../api/siteswap'
import { jugglerName, jugglerSheets, type Side } from '../lib/jugglerSheets'
import { HandSideMark } from './HandSide'

/**
 * A passing pattern juggler by juggler: what each holds at the start and
 * what each throws over one span, with the hand, the catcher and whether a
 * pass goes straight or crossed. Built from the pattern's ladder, so it
 * fits passing siteswaps (`<4p3|34p>`); for one juggler use the ladder
 * diagram instead.
 */
export function JugglerSheets({ pattern }: { pattern: string }) {
  const { t } = useTranslation()
  const ladder = useQuery(siteswapQueries.ladder(pattern, 'span'))
  if (!ladder.data || ladder.data.jugglers < 2) return null
  const side = (s: Side) => (s === 'R' ? t('siteswap.sheets.right') : t('siteswap.sheets.left'))
  return (
    <Stack gap="md">
      <Title order={5}>{t('siteswap.sheets.title')}</Title>
      {jugglerSheets(ladder.data).map((sheet) => (
        <Stack key={sheet.juggler} gap={4}>
          <Group gap="sm" wrap="nowrap">
            <Text size="sm" fw={600}>
              {t('siteswap.sheets.juggler', { name: jugglerName(sheet.juggler) })}
            </Text>
            <StartPosition right={sheet.start[0]} left={sheet.start[1]} />
          </Group>
          <Table striped verticalSpacing={4}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('siteswap.sheets.beat')}</Table.Th>
                <Table.Th>{t('siteswap.sheets.hand')}</Table.Th>
                <Table.Th>{t('siteswap.sheets.throw')}</Table.Th>
                <Table.Th>{t('siteswap.sheets.caughtBy')}</Table.Th>
                <Table.Th>{t('siteswap.sheets.lands')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {sheet.throws.map((th) => {
                const catcher = t('siteswap.sheets.catcher', {
                  name: jugglerName(th.catcher),
                  hand: side(th.catchHand),
                })
                return (
                  <Table.Tr key={`${th.beat}-${th.hand}`}>
                    <Table.Td>{th.beat}</Table.Td>
                    <Table.Td>{side(th.hand)}</Table.Td>
                    <Table.Td ff="monospace">{th.pass ? `${th.height}p` : th.height}</Table.Td>
                    <Table.Td>
                      {th.pass
                        ? t('siteswap.sheets.pass', {
                            catcher,
                            way: th.straight
                              ? t('siteswap.sheets.straight')
                              : t('siteswap.sheets.crossed'),
                          })
                        : catcher}
                    </Table.Td>
                    <Table.Td>{th.lands}</Table.Td>
                  </Table.Tr>
                )
              })}
            </Table.Tbody>
          </Table>
        </Stack>
      ))}
    </Stack>
  )
}

/**
 * The props in each hand at the start: a hand and its count, left then
 * right as the juggler sees them; the sentence on hover and for a screen
 * reader.
 */
function StartPosition({ right, left }: { right: number; left: number }) {
  const { t } = useTranslation()
  const label = t('siteswap.sheets.start', { right, left })
  return (
    <Tooltip label={label}>
      <Group gap={10} wrap="nowrap" c="dimmed" role="img" aria-label={label}>
        <Group gap={2} wrap="nowrap">
          <HandSideMark side="left" size={16} />
          <Text size="sm" inherit>
            {left}
          </Text>
        </Group>
        <Group gap={2} wrap="nowrap">
          <HandSideMark side="right" size={16} />
          <Text size="sm" inherit>
            {right}
          </Text>
        </Group>
      </Group>
    </Tooltip>
  )
}
