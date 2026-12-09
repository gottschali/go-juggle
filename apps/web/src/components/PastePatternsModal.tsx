import { Badge, Button, Group, Modal, ScrollArea, Stack, Text, Textarea } from '@mantine/core'
import type { MantineColor } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { addPatternsToList, listQueries } from '../api/lists'
import { trickQueries } from '../api/tricks'
import type { PatternLineResult, PatternOutcome } from '../api/types'
import { infoColor, invalidColor, neutralColor, validColor, warningColor } from '../colors'
import { parsePastedPatterns, type PastedPattern } from '../lib/pastedPatterns'
import { ErrorAlert } from './ErrorAlert'
import { MAX_SAVED_SITESWAPS } from './SaveSiteswapsToListModal'

const outcomes: Record<PatternOutcome, { label: string; color: MantineColor }> = {
  reused: { label: 'Existing', color: infoColor },
  renamed: { label: 'Gets name', color: infoColor },
  renamedOnList: { label: 'Gets name', color: infoColor },
  created: { label: 'New', color: validColor },
  onList: { label: 'On list', color: neutralColor },
  repeated: { label: 'Repeat', color: neutralColor },
  invalid: { label: 'Invalid', color: invalidColor },
  nameTaken: { label: 'Name taken', color: warningColor },
}

const adds = (l: PatternLineResult) =>
  l.outcome === 'reused' || l.outcome === 'renamed' || l.outcome === 'created'

/** What a line's badge leaves to say: which trick it comes to, or why it is skipped. */
function detail(l: PatternLineResult, line: number): string {
  switch (l.outcome) {
    case 'reused':
      return l.trickName && l.trickName !== l.name
        ? `As your trick "${l.trickName}"`
        : 'Your trick for this pattern'
    case 'renamed':
      return 'Your unnamed trick for this pattern gets the name'
    case 'renamedOnList':
      return 'Gets the name and keeps its place on the list'
    case 'created':
      return l.name ? 'A new trick' : 'A new trick with just the siteswap'
    case 'onList':
      return l.trickName ? `"${l.trickName}" is on the list already` : 'On the list already'
    case 'repeated':
      return 'The same trick as an earlier line'
    case 'invalid':
      return `Line ${line}: not a siteswap${l.error ? ` (${l.error})` : ''}`
    case 'nameTaken':
      return `Line ${line}: another of your tricks has this name`
  }
}

function PatternLineRow({ result, line }: { result: PatternLineResult; line: number }) {
  const { label, color } = outcomes[result.outcome]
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
      <Badge color={color} style={{ flexShrink: 0 }}>
        {label}
      </Badge>
    </Group>
  )
}

function summary(lines: PatternLineResult[], committed: boolean): string {
  const added = lines.filter(adds).length
  const renamedOnList = lines.filter((l) => l.outcome === 'renamedOnList').length
  const skipped = lines.length - added - renamedOnList
  const what = `${added} of ${lines.length} ${lines.length === 1 ? 'pattern' : 'patterns'}`
  const additions = `${committed ? 'Added' : 'Will add'} ${what}`
  const names = `${committed ? 'Named' : 'Will name'} ${renamedOnList} ${renamedOnList === 1 ? 'trick' : 'tricks'} in place`
  const changes = renamedOnList === 0 ? additions : added === 0 ? names : `${additions}. ${names}`
  return `${changes}${skipped > 0 ? `, skipping ${skipped}` : ''}.`
}

interface PastePatternsModalProps {
  /** The list to add to: one the user owns. */
  listId: string
  opened: boolean
  onClose: () => void
}

/**
 * Adds pasted lines of `<siteswap> [name]` to a list the user owns, after
 * a preview of what each line will do: go in as one of the user's tricks,
 * give their unnamed trick for the pattern the name, create a trick, or
 * be skipped (on the list already, not a siteswap, a name another trick
 * has). For picking one trick, the list's "Add a trick" field; for a batch
 * of patterns found elsewhere in the app, SaveSiteswapsToListModal.
 */
export function PastePatternsModal({ listId, opened, onClose }: PastePatternsModalProps) {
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
    <Modal opened={opened} onClose={close} title="Paste patterns">
      {shown ? (
        <Stack gap="sm">
          <Text size="sm">{summary(shown, done !== null)}</Text>
          <ScrollArea.Autosize
            mah={360}
            type="auto"
            offsetScrollbars
            // Focusable, so the lines can be scrolled with the keyboard.
            viewportProps={{ tabIndex: 0, role: 'region', 'aria-label': 'What each line does' }}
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
          <ErrorAlert error={save.error} title="Could not add the patterns" />
          <Group justify="flex-end">
            {done ? (
              <Button onClick={close}>Done</Button>
            ) : (
              <>
                <Button
                  variant="subtle"
                  onClick={() => {
                    save.reset()
                    setPreview(null)
                  }}
                >
                  Edit
                </Button>
                <Button
                  onClick={() => save.mutate()}
                  loading={save.isPending}
                  disabled={toAdd === 0 && !hasNamesToSave}
                >
                  {hasNamesToSave
                    ? 'Apply changes'
                    : `Add ${toAdd} ${toAdd === 1 ? 'pattern' : 'patterns'}`}
                </Button>
              </>
            )}
          </Group>
        </Stack>
      ) : (
        <Stack gap="sm">
          <Textarea
            label="Patterns"
            description="One per line: the siteswap, then a name if you like. Lines starting with # are skipped."
            placeholder={'441 Shower\n531\n(4,2x)(2x,4) Box'}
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
                ? `At most ${MAX_SAVED_SITESWAPS} patterns at a time; this has ${parsed.length}.`
                : undefined
            }
          />
          <ErrorAlert error={check.error} title="Could not check the patterns" />
          <Group justify="space-between">
            <Text size="sm" c="dimmed">
              {parsed.length > 0
                ? `${parsed.length} ${parsed.length === 1 ? 'pattern' : 'patterns'}`
                : null}
            </Text>
            <Group gap="xs">
              <Button variant="subtle" onClick={close}>
                Cancel
              </Button>
              <Button
                onClick={() => check.mutate(parsed)}
                loading={check.isPending}
                disabled={parsed.length === 0 || tooMany}
              >
                Preview
              </Button>
            </Group>
          </Group>
        </Stack>
      )}
    </Modal>
  )
}
