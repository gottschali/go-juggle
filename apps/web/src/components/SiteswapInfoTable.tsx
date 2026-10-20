import { Group, SimpleGrid, Text } from '@mantine/core'
import type { SiteswapInfo } from '../api/types'
import { SiteswapLink } from './SiteswapLink'
import { SiteswapStatesSequence } from './SiteswapStatesSequence'

const formatBoolean = (value?: boolean) => (value ? 'Yes' : 'No')

const na_ize = (value?: string | number | boolean) =>
  value === undefined ? 'n/a' : value.toString()

const getInfoItems = (info: SiteswapInfo) => [
  { label: 'Valid', value: formatBoolean(info.valid) },
  { label: 'Props', value: na_ize(info.props) },
  { label: 'Jugglers', value: na_ize(info.jugglers) },
  { label: 'Period', value: na_ize(info.period) },
  { label: 'Max height', value: na_ize(info.max_height) },
  { label: 'Prime', value: formatBoolean(info.is_prime) },
  { label: 'Excited', value: formatBoolean(info.is_excited) },
  { label: 'Multiplex', value: na_ize(info.multiplex) },
]

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Group justify="space-between" align="flex-start">
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      {children}
    </Group>
  )
}

/**
 * A siteswap's properties as a label/value grid, plus (with details) its
 * entry/exit, states, decomposition, orbits, and inverse. Shared by the
 * Siteswap Info page and the trick page.
 */
export function SiteswapInfoTable({
  info,
  details = true,
  onStateClick,
  activeState,
}: {
  info: SiteswapInfo
  details?: boolean
  /** Makes the listed states clickable (the Info page points them out in its state graph). */
  onStateClick?: (state: string) => void
  activeState?: string | null
}) {
  return (
    <>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="xs">
        {getInfoItems(info).map((item) => (
          <Group key={item.label} justify="space-between">
            <Text size="sm" c="dimmed">
              {item.label}
            </Text>
            <Text size="sm" fw={500}>
              {item.value}
            </Text>
          </Group>
        ))}
      </SimpleGrid>

      {details ? (
        <>
          {info.is_excited && info.entry ? (
            <Row label="Entry">
              <Text size="sm">{info.entry}</Text>
            </Row>
          ) : null}
          {/* TODO: add a link to a transition app that allows to
              calculate arbitrary transition from/to of this pattern */}
          {info.is_excited && info.exit ? (
            <Row label="Exit">
              <Text size="sm">{info.exit}</Text>
            </Row>
          ) : null}
          {info.states && info.states.length > 0 ? (
            <Row label="States">
              <SiteswapStatesSequence
                states={info.states}
                onStateClick={onStateClick}
                activeState={activeState}
              />
            </Row>
          ) : null}
          {info.composition && info.composition.length > 0 ? (
            <Row label="Decomposition">
              <Group gap="xs" wrap="wrap" justify="flex-end">
                {info.composition.map((p, i) => (
                  <SiteswapLink key={i} pattern={p} />
                ))}
              </Group>
            </Row>
          ) : null}
          {info.orbits && info.orbits.length > 0 ? (
            <Row label="Orbits">
              <Group gap="xs" wrap="wrap" justify="flex-end">
                {info.orbits.map((p, i) => (
                  <SiteswapLink key={i} pattern={p} />
                ))}
              </Group>
            </Row>
          ) : null}
          {info.inverse ? (
            <Row label="Inverse">
              <SiteswapLink pattern={info.inverse} />
            </Row>
          ) : null}
        </>
      ) : null}
    </>
  )
}
