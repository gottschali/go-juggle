import {
  Accordion,
  Group,
  Paper,
  Progress,
  SimpleGrid,
  Stack,
  Text,
  Title,
  Tooltip,
} from '@mantine/core'
import type { Highlights } from '../../api/profile'
import { formatDuration } from '../../lib/duration'
import { practiceBadges } from '../../lib/practiceBadges'
import { BadgeArt } from './BadgeArt'
import { useTranslation } from 'react-i18next'

type Props = Pick<Highlights, 'badges' | 'badgeCatalog'>

export function ProfileBadges({ badges: earned, badgeCatalog }: Props) {
  const { t } = useTranslation()
  const available = practiceBadges.flatMap(([id, name, description], index) => {
    const progress = badgeCatalog?.find((item) => item.id === id)
    if (!progress || earned.some((badge) => badge.id === id)) return []
    return [{ name, description, index, progress }]
  })
  if (earned.length === 0 && available.length === 0) return null

  return (
    <Stack gap="xs" id="badges">
      <Title order={4}>{t('profile.badges', 'Badges')}</Title>
      {earned.length > 0 && (
        <SimpleGrid cols={{ base: 1, xs: 2, md: 3 }} spacing="xs">
          {practiceBadges.map(([id, name, description], index) => {
            const badge = earned.find((item) => item.id === id)
            if (!badge) return null
            return (
              <Tooltip
                key={id}
                label={t(
                  'profile.holdersOfPopulationJugglers',
                  '{{holders}} of {{population}} jugglers',
                  {
                    holders: badge.holders.toLocaleString(),
                    population: badge.population.toLocaleString(),
                  },
                )}
                events={{ hover: true, focus: true, touch: true }}
              >
                <Paper p="xs" radius="md" tabIndex={0}>
                  <Group gap="xs" wrap="nowrap">
                    <BadgeArt index={index} />
                    <div>
                      <Text fw={600}>{name}</Text>
                      <Text size="xs">{description}</Text>
                    </div>
                  </Group>
                </Paper>
              </Tooltip>
            )
          })}
        </SimpleGrid>
      )}
      {available.length > 0 && (
        <Accordion>
          <Accordion.Item value="available">
            <Accordion.Control>
              {t('profile.availableBadgesLength', 'Available badges ({{length}})', {
                length: available.length,
              })}
            </Accordion.Control>
            <Accordion.Panel>
              <SimpleGrid cols={{ base: 1, xs: 2, md: 3 }} spacing="xs">
                {available.map(({ name, description, index, progress }) => {
                  const value = Math.min(progress.target, progress.value)
                  const format =
                    progress.id === 'minute-run' || progress.id === 'hour-juggled'
                      ? formatDuration
                      : (amount: number) => amount.toLocaleString()
                  return (
                    <Paper key={progress.id} p="xs" radius="md">
                      <Group gap="xs" wrap="nowrap">
                        <BadgeArt index={index} />
                        <Stack gap={4} style={{ flex: 1 }}>
                          <Text fw={600}>{name}</Text>
                          <Text size="xs">{description}</Text>
                          {progress.closed ? (
                            <Text size="xs" c="dimmed">
                              {t('profile.badgeCutoffPassed', 'Badge cutoff passed')}
                            </Text>
                          ) : (
                            <>
                              <Progress
                                size="xs"
                                value={(value / progress.target) * 100}
                                aria-label={t('profile.nameProgress', '{{name}} progress', {
                                  name,
                                })}
                              />
                              <Text size="xs" c="dimmed">
                                {format(value)} / {format(progress.target)}
                              </Text>
                            </>
                          )}
                        </Stack>
                      </Group>
                    </Paper>
                  )
                })}
              </SimpleGrid>
            </Accordion.Panel>
          </Accordion.Item>
        </Accordion>
      )}
    </Stack>
  )
}
