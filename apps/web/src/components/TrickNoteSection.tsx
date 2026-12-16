import { Group, Paper, Stack, Text, Textarea } from '@mantine/core'
import { useDebouncedCallback } from '@mantine/hooks'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { saveTrickNote, trickQueries } from '../api/tricks'
import type { TrickNote } from '../api/types'
import { DifficultyPicker } from './DifficultyPicker'
import { PrivateMark } from './PrivateMark'
import { dangerColor, neutralColor, themeVar } from '../colors'
import { SectionTitle } from './TrickSectionTitle'
import { useTranslation } from 'react-i18next'

/**
 * The user's private note and difficulty rating, saved a moment after they
 * stop typing. Mounted once the note has loaded, so its state starts from
 * the saved value.
 */
function NoteEditor({ trickId, saved }: { trickId: string; saved: TrickNote }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [note, setNote] = useState(saved.note ?? '')
  const [difficulty, setDifficulty] = useState<number | ''>(saved.difficulty ?? '')
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  const save = useMutation({
    mutationFn: (next: { note: string; difficulty: number | '' }) =>
      saveTrickNote(trickId, {
        note: next.note,
        difficulty: next.difficulty === '' ? undefined : next.difficulty,
      }),
    onMutate: () => setStatus('saving'),
    onSuccess: (data) => {
      queryClient.setQueryData(trickQueries.note(trickId).queryKey, data)
      setStatus('saved')
    },
    onError: () => setStatus('error'),
  })
  const debouncedSave = useDebouncedCallback(
    (next: { note: string; difficulty: number | '' }) => save.mutate(next),
    { delay: 800, flushOnUnmount: true },
  )

  return (
    // Set apart from the trick's published details above: a tinted,
    // dashed box marked private, since only the user sees what's in it.
    <Paper
      p="sm"
      radius="md"
      bg={themeVar(neutralColor, 'light')}
      style={{ borderStyle: 'dashed' }}
    >
      <Stack gap={4}>
        <Group gap="xs" justify="space-between">
          <SectionTitle>{t('trick.myNotes', 'My notes')}</SectionTitle>
          <Group gap="xs">
            {status !== 'idle' && (
              <Text size="xs" c={status === 'error' ? dangerColor : 'dimmed'}>
                {status === 'saving'
                  ? t('trick.saving', 'Saving...')
                  : status === 'saved'
                    ? t('shared.saved2', 'Saved')
                    : t('shared.couldNotSave', 'Could not save')}
              </Text>
            )}
            <PrivateMark
              tooltip={t(
                'trick.yourNotesAndDifficultyRatingAreYours',
                'Your notes and difficulty rating are yours alone, even on a shared trick',
              )}
            />
          </Group>
        </Group>
        {/* The rating drops below the note on a phone, rather than squeezing it. */}
        <Group align="flex-start">
          <Textarea
            aria-label={t('shared.note', 'Note')}
            placeholder={t(
              'trick.cuesWhatToWorkOnHowItFelt',
              'Cues, what to work on, how it felt...',
            )}
            autosize
            minRows={2}
            value={note}
            onChange={(e) => {
              const value = e.currentTarget.value
              setNote(value)
              debouncedSave({ note: value, difficulty })
            }}
            flex={1}
            miw={220}
          />
          <DifficultyPicker
            label={t('trick.myDifficulty', 'My difficulty')}
            height={18}
            value={difficulty}
            onChange={(value) => {
              setDifficulty(value)
              debouncedSave({ note, difficulty: value })
            }}
          />
        </Group>
      </Stack>
    </Paper>
  )
}

export function TrickNoteSection({ trickId }: { trickId: string }) {
  const noteQuery = useQuery(trickQueries.note(trickId))
  if (!noteQuery.data) return null
  return <NoteEditor trickId={trickId} saved={noteQuery.data} />
}
