import { capitalizeFirst, listParts, failedText } from '../lib/translationText'
import { noun, countOf } from '../lib/noun'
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
          ? i18next.t('siteswap.pastePatterns.communityTrickTrickName', {
              trickName: l.trickName,
            })
          : i18next.t('siteswap.pastePatterns.communityTrickPattern')
      }
      return l.trickName && l.trickName !== l.name
        ? i18next.t('siteswap.pastePatterns.trickTrickName', {
            trickName: l.trickName,
          })
        : i18next.t('siteswap.nounPattern', {
            noun: noun('trick', 1),
          })
    case 'renamed':
      return i18next.t('siteswap.pastePatterns.unnamedTrickPattern')
    case 'renamedOnList':
      return i18next.t('siteswap.pastePatterns.getsNameKeeps')
    case 'created':
      return l.name
        ? i18next.t('siteswap.pastePatterns.newTrick')
        : i18next.t('siteswap.pastePatterns.newTrickSiteswap')
    case 'onList':
      return l.trickName
        ? i18next.t('siteswap.pastePatterns.skippedTrickNameAlready', { trickName: l.trickName })
        : i18next.t('siteswap.pastePatterns.skippedAlreadyList')
    case 'repeated':
      return i18next.t('siteswap.pastePatterns.skippedRepeatsEarlier')
    case 'invalid':
      return i18next.t('siteswap.pastePatterns.lineNotSiteswap', {
        line,
        val: l.error ? ` (${l.error})` : '',
      })
    case 'nameTaken':
      return i18next.t('siteswap.pastePatterns.lineAnotherTricks', { line })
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
  const additions = i18next.t(
    committed ? 'siteswap.pastePatterns.addedOf' : 'siteswap.pastePatterns.willAddOf',
    { count: lines.length, added },
  )
  const names = i18next.t(
    committed ? 'siteswap.pastePatterns.namedInPlace' : 'siteswap.pastePatterns.willNameInPlace',
    { count: renamedOnList },
  )
  const changes = renamedOnList === 0 ? additions : added === 0 ? names : `${additions}. ${names}`
  return i18next.t('common.sentence', {
    text: listParts([
      changes,
      skipped > 0 && i18next.t('siteswap.pastePatterns.skipping', { skipped }),
    ]),
  })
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
    <Modal opened={opened} onClose={close} title={t('common.pastePatterns')}>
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
              'aria-label': t('siteswap.pastePatterns.whatLine'),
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
            title={failedText('add', t('siteswap.pastePatterns.thePatterns'))}
          />
          <Group justify="flex-end">
            {done ? (
              <Button onClick={close}>{t('common.done')}</Button>
            ) : (
              <>
                <Button
                  variant="subtle"
                  onClick={() => {
                    save.reset()
                    setPreview(null)
                  }}
                >
                  {t('common.edit')}
                </Button>
                <Button
                  onClick={() => save.mutate()}
                  loading={save.isPending}
                  disabled={toAdd === 0 && !hasNamesToSave}
                >
                  {hasNamesToSave
                    ? t('siteswap.pastePatterns.applyChanges')
                    : t('siteswap.pastePatterns.addCountPatterns', { count: toAdd })}
                </Button>
              </>
            )}
          </Group>
        </Stack>
      ) : (
        <Stack gap="sm">
          <Textarea
            label={capitalizeFirst(noun('pattern', 2, 'title'))}
            description={t('siteswap.pastePatterns.perLineSiteswap')}
            placeholder={t('siteswap.pastePatterns.441Shower531')}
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
                ? t('siteswap.pastePatterns.mAXSAVEDSITESWAPS', {
                    MAX_SAVED_SITESWAPS,
                    length: parsed.length,
                  })
                : undefined
            }
          />
          <ErrorAlert
            error={check.error}
            title={failedText('check', t('siteswap.pastePatterns.thePatterns'))}
          />
          <Group justify="space-between">
            <Text size="sm" c="dimmed">
              {parsed.length > 0 ? countOf('pattern', parsed.length) : null}
            </Text>
            <Group gap="xs">
              <Button variant="subtle" onClick={close}>
                {t('common.cancel')}
              </Button>
              <Button
                onClick={() => check.mutate(parsed)}
                loading={check.isPending}
                disabled={parsed.length === 0 || tooMany}
              >
                {t('siteswap.pastePatterns.preview')}
              </Button>
            </Group>
          </Group>
        </Stack>
      )}
    </Modal>
  )
}
