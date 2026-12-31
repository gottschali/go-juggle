import { capitalizeFirst, lowercaseFirst, listParts, failedText } from '../lib/translationText'
import { SiteswapPatternInput } from './SiteswapPatternInput'
import {
  Alert,
  Anchor,
  Button,
  Checkbox,
  FileInput,
  Group,
  List,
  Modal,
  ScrollArea,
  Stack,
  Stepper,
  Table,
  Text,
  TextInput,
  VisuallyHidden,
} from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorAlert } from './ErrorAlert'
import { StatusMark } from './StatusMark'
import { commitPracticeImport, previewPracticeImport } from '../api/importing'
import { statsQueries } from '../api/stats'
import { tagQueries } from '../api/tags'
import { goalQueries } from '../api/goals'
import { trickQueries } from '../api/tricks'
import { importRecording } from '../api/practice'
import type { ImportPlan, ImportResult, ImportTrick, RecordingResult } from '../api/types'
import { AddIcon, UploadIcon } from '../icons'
import { formatMetricValue } from '../lib/duration'
import { invalidateRecording } from '../lib/invalidate'
import { sessionHref } from '../lib/routes'
import { achievedColor, warningColor } from '../colors'
import { Trans, useTranslation } from 'react-i18next'
import { noun, countOf } from '../lib/noun'

/** One trick of the plan as the user reviews it: whether to import it, and its name and siteswap as edited. */
interface ReviewRow {
  trick: ImportTrick
  include: boolean
  name: string
  siteswap: string
}

/** The results a trick would get, leaving out those already logged. */
const newLogs = (trick: ImportTrick) => trick.logs.filter((l) => !l.duplicate)

/** "325 catches, 2m 10s" for a trick's best results. */
function bestResults(trick: ImportTrick): string {
  const best = (metric: 'catches' | 'duration') => {
    const values = trick.logs.filter((l) => l.metric === metric).map((l) => l.value)
    return values.length
      ? formatMetricValue(metric, Math.max(...values)) + (metric === 'catches' ? ' catches' : '')
      : null
  }
  return [best('catches'), best('duration')].filter(Boolean).join(', ')
}

const toRows = (plan: ImportPlan): ReviewRow[] =>
  plan.tricks.map((trick) => ({
    trick,
    // Nothing left to add to a trick whose results are all logged already.
    include: !trick.existingTrickId || newLogs(trick).length > 0 || trick.videos.length > 0,
    name: trick.name,
    siteswap: trick.siteswap,
  }))

function UploadStep({
  tag,
  onTagChange,
  onPlanned,
  onRecorded,
}: {
  tag: string
  onTagChange: (tag: string) => void
  onPlanned: (plan: ImportPlan) => void
  onRecorded: (result: RecordingResult) => void
}) {
  const { t } = useTranslation()
  const [file, setFile] = useState<File | null>(null)
  const preview = useMutation({
    mutationFn: async (f: File) =>
      previewPracticeImport(await f.text(), Intl.DateTimeFormat().resolvedOptions().timeZone),
    onSuccess: (plan) => {
      onPlanned(plan)
    },
    meta: { showsError: true, startsGuest: true },
  })
  // A recorded session says what each run was, so there is nothing to review:
  // a run whose trick is unknown is sorted on the session's page.
  const isRecording = file !== null && /\.json$/i.test(file.name)
  const record = useMutation({
    mutationFn: async (f: File) => {
      let recording: unknown
      try {
        recording = JSON.parse(await f.text())
      } catch {
        throw new Error(t('watch.import.notASession'))
      }
      return importRecording(recording)
    },
    onSuccess: onRecorded,
    meta: { showsError: true, startsGuest: true },
  })

  return (
    <Stack gap="sm">
      <Text size="sm">
        <Trans
          i18nKey="tricks.importTricks.bringRecordsKeep"
          components={{
            records: (
              <Anchor href="https://juggling-records.com" target="_blank" rel="noreferrer">
                {' '}
              </Anchor>
            ),
          }}
        />
      </Text>
      <Text size="sm" c="dimmed">
        {t('tricks.importTricks.youllSeeEverything')}
      </Text>
      <FileInput
        label={t('watch.import.file')}
        placeholder={t('tricks.importTricks.pickFile')}
        accept=".csv,text/csv,.json,application/json"
        leftSection={<UploadIcon size={14} />}
        value={file}
        onChange={setFile}
        clearable
      />
      {isRecording ? null : (
        <TextInput
          label={t('tricks.importTricks.tagNewTricks')}
          description={t('tricks.importTricks.findThemAgain')}
          value={tag}
          onChange={(e) => onTagChange(e.currentTarget.value)}
        />
      )}
      <ErrorAlert
        error={isRecording ? record.error : preview.error}
        title={t('tricks.importTricks.readFileFailed')}
      />
      <Group justify="flex-end">
        <Button
          onClick={() => file && (isRecording ? record : preview).mutate(file)}
          disabled={!file}
          loading={preview.isPending || record.isPending}
        >
          {isRecording ? t('common.import') : t('common.review')}
        </Button>
      </Group>
    </Stack>
  )
}

function ReviewStep({
  plan,
  rows,
  onRowsChange,
  tag,
  onBack,
  onImported,
}: {
  plan: ImportPlan
  rows: ReviewRow[]
  onRowsChange: (rows: ReviewRow[]) => void
  tag: string
  onBack: () => void
  onImported: (result: ImportResult) => void
}) {
  const { t } = useTranslation()
  const update = (i: number, patch: Partial<ReviewRow>) =>
    onRowsChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const chosen = rows.filter((r) => r.include)
  const created = chosen.filter((r) => !r.trick.existingTrickId).length
  const logs = chosen.reduce((n, r) => n + newLogs(r.trick).length, 0)
  const duplicates = rows.reduce((n, r) => n + r.trick.logs.length - newLogs(r.trick).length, 0)

  const commit = useMutation({
    mutationFn: () =>
      commitPracticeImport(
        chosen.map((r) => ({
          ...r.trick,
          name: r.name.trim(),
          siteswap: r.siteswap.trim(),
          logs: newLogs(r.trick),
        })),
        tag.trim(),
      ),
    onSuccess: onImported,
    meta: { showsError: true, startsGuest: true },
  })

  return (
    <Stack gap="sm">
      <Text size="sm">
        {t('tricks.importTricks.createdNewTricks', {
          created,
          tagNote: tag.trim() ? ` (tagged "${tag.trim()}")` : '',
          matched: chosen.length - created,
          logs,
          duplicatesNote:
            duplicates > 0 ? ` ${duplicates} results are logged already and left out.` : '',
        })}
      </Text>
      {plan.skipped.length > 0 ? (
        <Alert
          color={warningColor}
          title={t('tricks.importTricks.countRowsCant', { count: plan.skipped.length })}
        >
          <List size="xs">
            {plan.skipped.slice(0, 5).map((s) => (
              <List.Item key={s.line}>
                {t('tricks.importTricks.lineReason', {
                  line: s.line,
                  reason: s.reason,
                })}
              </List.Item>
            ))}
            {plan.skipped.length > 5 ? (
              <List.Item>
                {t('tricks.importTricks.length', {
                  length: plan.skipped.length - 5,
                })}
              </List.Item>
            ) : null}
          </List>
        </Alert>
      ) : null}
      <ScrollArea.Autosize mah="55vh">
        <Table verticalSpacing={4} stickyHeader>
          <Table.Thead>
            <Table.Tr>
              <Table.Th w={30}>
                <VisuallyHidden>{t('common.include')}</VisuallyHidden>
              </Table.Th>
              <Table.Th>{noun('trick', 1, 'title')}</Table.Th>
              <Table.Th w={{ base: 72, sm: 140 }}>{t('common.notation')}</Table.Th>
              <Table.Th>{t('tricks.importTricks.results')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((row, i) => {
              const existing = Boolean(row.trick.existingTrickId)
              const pending = newLogs(row.trick).length
              return (
                <Table.Tr key={row.trick.name} opacity={row.include ? 1 : 0.5}>
                  <Table.Td>
                    <Checkbox
                      aria-label={t('tricks.importTricks.importName', { name: row.name })}
                      checked={row.include}
                      onChange={(e) => update(i, { include: e.currentTarget.checked })}
                    />
                  </Table.Td>
                  <Table.Td>
                    {existing ? (
                      <Group gap={6}>
                        <Text size="sm">{row.trick.existingName || row.name}</Text>
                        <StatusMark>
                          {row.trick.community ? t('tricks.community') : t('tricks.existing')}
                        </StatusMark>
                      </Group>
                    ) : (
                      <Group gap={6} wrap="nowrap">
                        <TextInput
                          size="xs"
                          aria-label={t('common.name')}
                          value={row.name}
                          onChange={(e) => update(i, { name: e.currentTarget.value })}
                          flex={1}
                        />
                        <StatusMark icon={AddIcon} color={achievedColor}>
                          {capitalizeFirst(t('common.new'))}
                        </StatusMark>
                      </Group>
                    )}
                  </Table.Td>
                  <Table.Td>
                    {existing ? (
                      <Text size="sm">{row.siteswap}</Text>
                    ) : (
                      <SiteswapPatternInput
                        value={row.siteswap}
                        onChange={(siteswap) => update(i, { siteswap })}
                        // A row of a table: the check, without the keypad.
                        assistance={false}
                        inputProps={{
                          size: 'xs',
                          label: undefined,
                          'aria-label': t('tricks.importTricks.siteswapName', { name: row.name }),
                          placeholder: lowercaseFirst(t('tricks.batchActions.none')),
                        }}
                      />
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Text size="xs">
                      {listParts([
                        pending < row.trick.logs.length
                          ? `${countOf('log', pending)} ${t('tricks.importTricks.alreadyLogged', { count: row.trick.logs.length - pending })}`
                          : countOf('log', pending),
                        row.trick.videos.length > 0 &&
                          (row.trick.community
                            ? t('tricks.importTricks.inMyNotes', {
                                videos: countOf('video', row.trick.videos.length),
                              })
                            : countOf('video', row.trick.videos.length)),
                      ])}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {t('tricks.importTricks.bestResults', { results: bestResults(row.trick) })}
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )
            })}
          </Table.Tbody>
        </Table>
      </ScrollArea.Autosize>
      <ErrorAlert error={commit.error} title={failedText('import')} />
      <Group justify="space-between">
        <Button variant="default" onClick={onBack}>
          {t('common.back')}
        </Button>
        <Button
          onClick={() => commit.mutate()}
          loading={commit.isPending}
          disabled={chosen.length === 0}
        >
          {t('tricks.importTricks.importCountTricks', { count: chosen.length })}
        </Button>
      </Group>
    </Stack>
  )
}

/**
 * Seeds the trick library from another tracker's CSV export: upload the
 * file, review what it would add (tricks to create, with their guessed
 * siteswaps, and results to log), then import it all at once.
 */
export function ImportTricksWizard({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [step, setStep] = useState(0)
  const [tag, setTag] = useState('Imported')
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const [rows, setRows] = useState<ReviewRow[]>([])
  const [result, setResult] = useState<ImportResult | null>(null)
  const [recorded, setRecorded] = useState<RecordingResult | null>(null)

  const close = () => {
    onClose()
    setStep(0)
    setPlan(null)
    setResult(null)
    setRecorded(null)
  }

  return (
    <Modal opened={opened} onClose={close} title={t('tricks.importTricks.records')} size="xl">
      <Stepper active={step} size="sm" allowNextStepsSelect={false}>
        <Stepper.Step
          label={t('tricks.importTricks.upload')}
          description={t('tricks.importTricks.cSVExport')}
        >
          <UploadStep
            tag={tag}
            onTagChange={setTag}
            onPlanned={(p) => {
              setPlan(p)
              setRows(toRows(p))
              setStep(1)
            }}
            onRecorded={(r) => {
              setRecorded(r)
              setStep(2)
              invalidateRecording(queryClient)
            }}
          />
        </Stepper.Step>
        <Stepper.Step
          label={t('common.review')}
          description={t('tricks.importTricks.whatGetsAdded')}
        >
          {plan ? (
            <ReviewStep
              plan={plan}
              rows={rows}
              onRowsChange={setRows}
              tag={tag}
              onBack={() => setStep(0)}
              onImported={(r) => {
                setResult(r)
                setStep(2)
                for (const queryKey of [
                  trickQueries.all(),
                  tagQueries.all(),
                  statsQueries.all(),
                  goalQueries.all(),
                ]) {
                  queryClient.invalidateQueries({ queryKey })
                }
              }}
            />
          ) : null}
        </Stepper.Step>
        <Stepper.Completed>
          {recorded ? (
            <Stack gap="sm">
              <Text size="sm">
                {t('watch.import.added', { count: recorded.added })}
                {recorded.skipped > 0
                  ? ` ${t('watch.import.skipped', { count: recorded.skipped })}`
                  : ''}
                {recorded.unsorted > 0
                  ? ` ${t('watch.import.unsorted', { count: recorded.unsorted })}`
                  : ''}
              </Text>
              <Group justify="flex-end">
                {recorded.sessionId ? (
                  <Button
                    component={Link}
                    to={sessionHref(recorded.sessionId)}
                    variant="default"
                    onClick={close}
                  >
                    {t('watch.import.openSession')}
                  </Button>
                ) : null}
                <Button onClick={close}>{t('common.done')}</Button>
              </Group>
            </Stack>
          ) : null}
          {result ? (
            <Stack gap="sm">
              <Text size="sm">
                {t('common.sentence', {
                  text: listParts([
                    t(
                      result.tricksCreated > 0
                        ? 'tricks.importTricks.addedLogsOnNew'
                        : 'tricks.importTricks.addedLogsOn',
                      {
                        count: result.logsAdded,
                        tricks: countOf('trick', result.tricksCreated + result.tricksUpdated),
                        created: result.tricksCreated,
                      },
                    ),
                    result.linksAdded > 0 &&
                      t('tricks.importTricks.withCountVideos', { count: result.linksAdded }),
                  ]),
                })}
              </Text>
              <Group justify="flex-end">
                <Button component={Link} to="/apps/practice-log" variant="default" onClick={close}>
                  {t('tricks.importTricks.openPracticeLog')}
                </Button>
                <Button onClick={close}>{t('common.done')}</Button>
              </Group>
            </Stack>
          ) : null}
        </Stepper.Completed>
      </Stepper>
    </Modal>
  )
}
