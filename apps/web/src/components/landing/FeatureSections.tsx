import { SimpleGrid, Stack } from '@mantine/core'
import {
  ExperimentalSection,
  IntegrationsSection,
  OrganizeSection,
  PillarsSection,
  TrainingSection,
  YourWaySection,
} from './LandingSections'

/** What Go Juggle offers, card by card: on the landing page, and still on a guest's home. */
export function FeatureSections() {
  return (
    <Stack gap="xl">
      <PillarsSection />
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
        <YourWaySection />
        <ExperimentalSection />
      </SimpleGrid>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
        <OrganizeSection />
        <TrainingSection />
      </SimpleGrid>
      <IntegrationsSection />
    </Stack>
  )
}
