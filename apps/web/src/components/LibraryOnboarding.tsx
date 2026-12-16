import { Button, Paper, SimpleGrid, Stack, Title } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { trickQueries, defaultCommunityFilters } from '../api/tricks'
import { UploadIcon } from '../icons'
import { CommunityBasicsButton } from './CommunityBasicsButton'
import stretched from './StretchedLink.module.css'
import { TrickCard } from './TrickTable'
import { useTranslation } from 'react-i18next'
import { lowercaseFirst } from '../lib/translationText'

/** Entry points for someone opening an empty library. */
export function LibraryOnboarding({
  onImport,
  onBrowse,
}: {
  onImport: () => void
  onBrowse: () => void
}) {
  const { t } = useTranslation()
  const { data } = useQuery(trickQueries.community(defaultCommunityFilters, 4))
  return (
    <Stack gap="md">
      <Paper p="lg" radius="md">
        <Stack gap="sm" align="center" ta="center">
          <Title order={5}>
            {t('shared.yourCollectionIsEmpty', 'Your {{collection}} is empty', {
              collection: lowercaseFirst(t('library.library', 'Library')),
            })}
          </Title>
          <CommunityBasicsButton />
          <Button
            variant="light"
            leftSection={<UploadIcon size={16} />}
            onClick={onImport}
            data-testid="onboarding-import"
          >
            {t('library.importYourRecords', 'Import your records')}
          </Button>
          <Button variant="subtle" onClick={onBrowse}>
            {t('library.browseCommunity', 'Browse Community')}
          </Button>
        </Stack>
      </Paper>
      {data && data.tricks.length > 0 && (
        <Stack gap="xs">
          <Title order={5}>{t('library.tryACommunityTrick', 'Try a community trick')}</Title>
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
            {data.tricks.map(({ trick }) => (
              <Paper key={trick.id} p="sm" className={stretched.card}>
                <TrickCard row={{ trick, lastPracticedAt: null }} linked withoutLastPracticed />
              </Paper>
            ))}
          </SimpleGrid>
        </Stack>
      )}
    </Stack>
  )
}
