import { SimpleGrid, Stack } from '@mantine/core'
import { FromTheBlog } from '../blog/FromTheBlog'
import { FeedbackSection } from '../FeedbackForm'
import { AboutProjectSection, ElsewhereSection, MakerNoteSection } from './LandingSections'

/** The end of the landing page: who makes Go Juggle, what it leaves to other sites, news and feedback. */
export function LandingClosing() {
  return (
    <Stack gap="xl">
      <MakerNoteSection />
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
        <AboutProjectSection />
        <ElsewhereSection />
      </SimpleGrid>
      <FromTheBlog />
      <FeedbackSection />
    </Stack>
  )
}
