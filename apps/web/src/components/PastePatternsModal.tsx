import { capitalizeFirst } from '../lib/translationText'
import { entityName } from '../lib/entityName'
import { Button, Group, Modal, ScrollArea, Stack, Text, Textarea } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { addPatternsToList, listQueries } from '../api/lists'
import { trickQueries } from '../api/tricks'
import type { PatternLineResult } from '../api/types'
import { parsePastedPatterns, type PastedPattern } from '../lib/pastedPatterns'
import { ErrorAlert } from './ErrorAlert'
import { MAX_SAVED_SITESWAPS } from './SaveSiteswapsToListModal'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

const adds = (l: PatternLineResult) =>
  l.outcome === 'reused' || l.outcome === 'renamed' || l.outcome === 'created'

/** Which trick a line adds or why it is skipped. */
function detail(l: PatternLineResult, line: number): string {
  switch (l.outcome) {
    case 'reused':
      if (l.community) {
        return l.trickName
          ? i18next.t('ui.communityTrickName', 'Community trick “{{trickName}}”', {
              trickName: l.trickName,
            })
          : i18next.t('ui.communityTrickForThisPattern', 'Community trick for this pattern')
      }
      return l.trickName && l.trickName !== l.name
        ? i18next.t('ui.asYourTrickName', 'As your trick "{{trickName}}"', {
            trickName: l.trickName,
          })
        : i18next.t('shared.yourNounForPattern', 'Your {{noun}} for this pattern', {
            noun: entityName('trick', 1),
          })
    case 'renamed':
      return i18next.t(
        'ui.yourUnnamedTrickForThisPatternGetsThe',
        'Your unnamed trick for this pattern gets the name',
      )
    case 'renamedOnList':
      return i18next.t(
        'ui.getsTheNameAndKeepsItsPlaceOnTheList',
        'Gets the name and keeps its place on the list',
      )
    case 'created':
      return l.name
        ? i18next.t('ui.aNewTrick', 'A new trick')
        : i18next.t('ui.aNewTrickWithJustTheSiteswap', 'A new trick with just the siteswap')
    case 'onList':
      return l.trickName
        ? i18next.t(
            'ui.skippedTrickNameIsAlreadyOnTheList',
            'Skipped: "{{trickName}}" is already on the list',
            { trickName: l.trickName },
          )
        : i18next.t('ui.skippedAlreadyOnTheList', 'Skipped: already on the list')
    case 'repeated':
      return i18next.t('ui.skippedRepeatsAnEarlierLine', 'Skipped: repeats an earlier line')
    case 'invalid':
      return i18next.t('ui.lineNotASiteswapVal', 'Line {{line}}: not a siteswap{{val}}', {
        line,
        val: l.error ? ` (${l.error})` : '',
      })
    case 'nameTaken':
      return i18next.t(
        'ui.lineAnotherOfYourTricksHasThisName',
        'Line {{line}}: another of your tricks has this name',
        { line },
      )
  }
}

function PatternLineRow({ result, line }: { result: PatternLineResult; line: number }) {
  return (
    <Group component="li" justify="space-between" align="flex-start" wrap="nowrap" gap="xs" py={4}>
      <Stack gap={0} miw={0}>
        <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
          <Text span ff="monospace" fw={600}>
            {result.notation}
          </Text>
          {result.name ? ` ${result.name}` : null}
        </Text>
        <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
          {detail(result, line)}
        </Text>
      </Stack>
    </Group>
  )
}

function summary(lines: PatternLineResult[], committed: boolean): string {
  const added = lines.filter(adds).length
  const renamedOnList = lines.filter((l) => l.outcome === 'renamedOnList').length
  const skipped = lines.length - added - renamedOnList
  const what = i18next.t('shared.addedOfCountPatterns', {
    defaultValue_one: '{{added}} of {{count}} pattern',
    defaultValue_other: '{{added}} of {{count}} patterns',
    count: lines.length,
    added,
  })
  const additions = `${committed ? 'Added' : 'Will add'} ${what}`
  const names = i18next.t('shared.valCountTricksInPlace', {
    defaultValue_one: '{{val}} {{count}} trick in place',
    defaultValue_other: '{{val}} {{count}} tricks in place',
    count: renamedOnList,
    val: committed ? i18next.t('ui.named', 'Named') : i18next.t('ui.willName', 'Will name'),
  })
  const changes = renamedOnList === 0 ? additions : added === 0 ? names : `${additions}. ${names}`
  return `${changes}${skipped > 0 ? i18next.t('ui.skippingSkipped', ', skipping {{skipped}}', { skipped }) : ''}.`
}

interface PastePatternsModalProps {
  /** The list to add to: one the user owns. */
  listId: string
  opened: boolean
  onClose: () => void
}

/**
 * Adds pasted lines of `<siteswap> [name]` to a list the user owns, after
 * a preview of what each line will do: reuse a community or personal trick,
 * give their unnamed trick for the pattern the name, create a trick, or
 * be skipped (on the list already, not a siteswap, a name another trick
 * has). For picking one trick, the list's "Add a trick" field; for a batch
 * of patterns found elsewhere in the app, SaveSiteswapsToListModal.
 */
export function PastePatternsModal({ listId, opened, onClose }: PastePatternsModalProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [text, setText] = useState('')
  const [preview, setPreview] = useState<PatternLineResult[] | null>(null)
  const [done, setDone] = useState<PatternLineResult[] | null>(null)
  const [patterns, setPatterns] = useState<PastedPattern[]>([])

  const parsed = parsePastedPatterns(text)
  const tooMany = parsed.length > MAX_SAVED_SITESWAPS
  const send = (ps: PastedPattern[], dryRun: boolean) =>
    addPatternsToList(
      listId,
      ps.map((p) => ({ notation: p.notation, name: p.name || undefined })),
      dryRun,
    )

  const check = useMutation({
    mutationFn: (patterns: PastedPattern[]) => send(patterns, true),
    onSuccess: ({ lines }, checkedPatterns) => {
      setPatterns(checkedPatterns)
      setPreview(lines)
    },
    meta: { showsError: true },
  })
  const save = useMutation({
    mutationFn: () => send(patterns, false),
    onSuccess: ({ lines }) => {
      setDone(lines)
      queryClient.invalidateQueries({ queryKey: listQueries.all() })
      queryClient.invalidateQueries({ queryKey: trickQueries.all() })
    },
    meta: { showsError: true },
  })

  const close = () => {
    // Keep what was typed unless it went in, so a stray close loses nothing.
    if (done) setText('')
    setPreview(null)
    setDone(null)
    check.reset()
    save.reset()
    onClose()
  }

  const shown = done ?? preview
  const toAdd = preview?.filter(adds).length ?? 0
  const hasNamesToSave = preview?.some((l) => l.outcome === 'renamedOnList') ?? false

  return (
    <Modal opened={opened} onClose={close} title={t('shared.pastePatterns', 'Paste patterns')}>
      {shown ? (
        <Stack gap="sm">
          <Text size="sm">{summary(shown, done !== null)}</Text>
          <ScrollArea.Autosize
            mah={360}
            type="auto"
            offsetScrollbars
            // Focusable, so the lines can be scrolled with the keyboard.
            viewportProps={{
              tabIndex: 0,
              role: 'region',
              'aria-label': t('ui.whatEachLineDoes', 'What each line does'),
            }}
          >
            <Stack component="ul" gap={0} m={0} p={0} style={{ listStyle: 'none' }}>
              {shown.map((result, i) => (
                // A pasted line's number is unique among them.
                <PatternLineRow
                  key={patterns[i]?.line ?? i}
                  result={result}
                  line={patterns[i]?.line ?? i + 1}
                />
              ))}
            </Stack>
          </ScrollArea.Autosize>
          <ErrorAlert
            error={save.error}
            title={t('ui.couldNotAddThePatterns', 'Could not add the patterns')}
          />
          <Group justify="flex-end">
            {done ? (
              <Button onClick={close}>{t('common:done', 'Done')}</Button>
            ) : (
              <>
                <Button
                  variant="subtle"
                  onClick={() => {
                    save.reset()
                    setPreview(null)
                  }}
                >
                  {t('common:edit', 'Edit')}
                </Button>
                <Button
                  onClick={() => save.mutate()}
                  loading={save.isPending}
                  disabled={toAdd === 0 && !hasNamesToSave}
                >
                  {hasNamesToSave
                    ? t('ui.applyChanges', 'Apply changes')
                    : t('shared.addCountPatterns', {
                        defaultValue_one: 'Add {{count}} pattern',
                        defaultValue_other: 'Add {{count}} patterns',
                        count: toAdd,
                      })}
                </Button>
              </>
            )}
          </Group>
        </Stack>
      ) : (
        <Stack gap="sm">
          <Textarea
            label={capitalizeFirst(t('shared.patterns', 'Patterns'))}
            description={t(
              'ui.onePerLineTheSiteswapThenANameIfYouLike',
              'One per line: the siteswap, then a name if you like. Lines starting with # are skipped.',
            )}
            placeholder={t('ui.shower53142x2x4Box', '441 Shower\n531\n(4,2x)(2x,4) Box')}
            value={text}
            onChange={(e) => setText(e.currentTarget.value)}
            autosize
            minRows={6}
            maxRows={12}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            data-autofocus
            styles={{ input: { fontFamily: 'var(--mantine-font-family-monospace)' } }}
            error={
              tooMany
                ? t(
                    'ui.atMostMaxSavedSiteswapsPatternsAtATime',
                    'At most {{MAX_SAVED_SITESWAPS}} patterns at a time; this has {{length}}.',
                    { MAX_SAVED_SITESWAPS, length: parsed.length },
                  )
                : undefined
            }
          />
          <ErrorAlert
            error={check.error}
            title={t('ui.couldNotCheckThePatterns', 'Could not check the patterns')}
          />
          <Group justify="space-between">
            <Text size="sm" c="dimmed">
              {parsed.length > 0
                ? t('shared.countPatterns', {
                    defaultValue_one: '{{count}} pattern',
                    defaultValue_other: '{{count}} patterns',
                    count: parsed.length,
                  })
                : null}
            </Text>
            <Group gap="xs">
              <Button variant="subtle" onClick={close}>
                {t('common:cancel', 'Cancel')}
              </Button>
              <Button
                onClick={() => check.mutate(parsed)}
                loading={check.isPending}
                disabled={parsed.length === 0 || tooMany}
              >
                {t('ui.preview', 'Preview')}
              </Button>
            </Group>
          </Group>
        </Stack>
      )}
    </Modal>
  )
}
