import { capitalizeFirst, lowercaseFirst } from '../lib/translationText'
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
import type { ImportPlan, ImportResult, ImportTrick } from '../api/types'
import { AddIcon, UploadIcon } from '../icons'
import { formatMetricValue } from '../lib/duration'
import { achievedColor, warningColor } from '../colors'
import { Trans, useTranslation } from 'react-i18next'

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
}: {
  tag: string
  onTagChange: (tag: string) => void
  onPlanned: (plan: ImportPlan) => void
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

  return (
    <Stack gap="sm">
      <Text size="sm">
        <Trans
          i18nKey="trick.importPracticeRecordsInstructions"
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
        {t(
          'trick.youllSeeEverythingBeforeAnythingIsAdded',
          "You'll see everything before anything is added.",
        )}
      </Text>
      <FileInput
        label={t('trick.csvFile', 'CSV file')}
        placeholder={t('trick.pickAFile', 'Pick a file')}
        accept=".csv,text/csv"
        leftSection={<UploadIcon size={14} />}
        value={file}
        onChange={setFile}
        clearable
      />
      <TextInput
        label={t('trick.tagForNewTricks', 'Tag for new tricks')}
        description={t(
          'trick.toFindThemAgainInYourLibraryLeaveEmpty',
          'To find them again in your library; leave empty for none',
        )}
        value={tag}
        onChange={(e) => onTagChange(e.currentTarget.value)}
      />
      <ErrorAlert
        error={preview.error}
        title={t('trick.couldNotReadTheFile', 'Could not read the file')}
      />
      <Group justify="flex-end">
        <Button
          onClick={() => file && preview.mutate(file)}
          disabled={!file}
          loading={preview.isPending}
        >
          {t('trick.review', 'Review')}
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
        {t(
          'trick.importedTricksSummary',
          '{{created}} new tricks{{tagNote}}; {{matched}} matched existing tricks, with {{logs}} results to log{{duplicatesNote}}.',
          {
            created,
            tagNote: tag.trim() ? ` (tagged "${tag.trim()}")` : '',
            matched: chosen.length - created,
            logs,
            duplicatesNote:
              duplicates > 0 ? ` ${duplicates} results are logged already and left out.` : '',
          },
        )}
      </Text>
      {plan.skipped.length > 0 ? (
        <Alert
          color={warningColor}
          title={t('shared.countRowsCantBeImported', {
            defaultValue_one: "{{count}} row can't be imported",
            defaultValue_other: "{{count}} rows can't be imported",
            count: plan.skipped.length,
          })}
        >
          <List size="xs">
            {plan.skipped.slice(0, 5).map((s) => (
              <List.Item key={s.line}>
                {t('trick.lineReason', 'Line {{line}}: {{reason}}', {
                  line: s.line,
                  reason: s.reason,
                })}
              </List.Item>
            ))}
            {plan.skipped.length > 5 ? (
              <List.Item>
                {t('trick.andLengthMore', 'and {{length}} more', {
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
                <VisuallyHidden>{t('shared.include', 'Include')}</VisuallyHidden>
              </Table.Th>
              <Table.Th>{t('shared.trick', 'Trick')}</Table.Th>
              <Table.Th w={{ base: 72, sm: 140 }}>{t('shared.siteswap', 'Siteswap')}</Table.Th>
              <Table.Th>{t('trick.results', 'Results')}</Table.Th>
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
                      aria-label={t('trick.importName', 'Import {{name}}', { name: row.name })}
                      checked={row.include}
                      onChange={(e) => update(i, { include: e.currentTarget.checked })}
                    />
                  </Table.Td>
                  <Table.Td>
                    {existing ? (
                      <Group gap={6}>
                        <Text size="sm">{row.trick.existingName || row.name}</Text>
                        <StatusMark>
                          {row.trick.community
                            ? t('shared.community', 'Community')
                            : t('trick.existing', 'Existing')}
                        </StatusMark>
                      </Group>
                    ) : (
                      <Group gap={6} wrap="nowrap">
                        <TextInput
                          size="xs"
                          aria-label={t('common:name', 'Name')}
                          value={row.name}
                          onChange={(e) => update(i, { name: e.currentTarget.value })}
                          flex={1}
                        />
                        <StatusMark icon={AddIcon} color={achievedColor}>
                          {capitalizeFirst(t('shared.new', 'New'))}
                        </StatusMark>
                      </Group>
                    )}
                  </Table.Td>
                  <Table.Td>
                    {existing ? (
                      <Text size="sm">{row.siteswap}</Text>
                    ) : (
                      <TextInput
                        size="xs"
                        aria-label={t('trick.siteswapOfName', 'Siteswap of {{name}}', {
                          name: row.name,
                        })}
                        placeholder={lowercaseFirst(t('trick.none', 'none'))}
                        value={row.siteswap}
                        onChange={(e) => update(i, { siteswap: e.currentTarget.value })}
                      />
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Text size="xs">
                      {pending}{' '}
                      {pending === 1
                        ? lowercaseFirst(t('shared.log', 'log'))
                        : lowercaseFirst(t('shared.logs', 'logs'))}
                      {pending < row.trick.logs.length
                        ? t('trick.valAlreadyLogged', '({{val}} already logged)', {
                            val: row.trick.logs.length - pending,
                          })
                        : ''}
                      {row.trick.videos.length > 0
                        ? t('shared.countVideosVal', {
                            defaultValue_one: ', {{count}} video{{val}}',
                            defaultValue_other: ', {{count}} videos{{val}}',
                            count: row.trick.videos.length,
                            val: row.trick.community ? t('trick.inMyNotes', ' in My notes') : '',
                          })
                        : ''}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {lowercaseFirst(t('shared.best', 'best'))} {bestResults(row.trick)}
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )
            })}
          </Table.Tbody>
        </Table>
      </ScrollArea.Autosize>
      <ErrorAlert error={commit.error} title={t('shared.couldNotImport', 'Could not import')} />
      <Group justify="space-between">
        <Button variant="default" onClick={onBack}>
          {t('common:back', 'Back')}
        </Button>
        <Button
          onClick={() => commit.mutate()}
          loading={commit.isPending}
          disabled={chosen.length === 0}
        >
          {t('shared.importCountTricks', {
            defaultValue_one: 'Import {{count}} trick',
            defaultValue_other: 'Import {{count}} tricks',
            count: chosen.length,
          })}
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

  const close = () => {
    onClose()
    setStep(0)
    setPlan(null)
    setResult(null)
  }

  return (
    <Modal
      opened={opened}
      onClose={close}
      title={t('trick.importTricksAndRecords', 'Import tricks and records')}
      size="xl"
    >
      <Stepper active={step} size="sm" allowNextStepsSelect={false}>
        <Stepper.Step
          label={t('trick.upload', 'Upload')}
          description={t('trick.aCsvExport', 'A CSV export')}
        >
          <UploadStep
            tag={tag}
            onTagChange={setTag}
            onPlanned={(p) => {
              setPlan(p)
              setRows(toRows(p))
              setStep(1)
            }}
          />
        </Stepper.Step>
        <Stepper.Step
          label={t('trick.review', 'Review')}
          description={t('trick.whatGetsAdded', 'What gets added')}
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
          {result ? (
            <Stack gap="sm">
              <Text size="sm">
                {t('shared.addedCountLogsOn', {
                  defaultValue_one: 'Added {{count}} log on',
                  defaultValue_other: 'Added {{count}} logs on',
                  count: result.logsAdded,
                })}{' '}
                {result.tricksCreated + result.tricksUpdated}{' '}
                {result.tricksCreated + result.tricksUpdated === 1
                  ? lowercaseFirst(t('shared.trick', 'trick'))
                  : lowercaseFirst(t('shared.tricks', 'tricks'))}
                {result.tricksCreated > 0
                  ? t('trick.tricksCreatedNew', '({{tricksCreated}} new)', {
                      tricksCreated: result.tricksCreated,
                    })
                  : ''}
                {result.linksAdded > 0
                  ? t('shared.withCountVideos', {
                      defaultValue_one: ', with {{count}} video',
                      defaultValue_other: ', with {{count}} videos',
                      count: result.linksAdded,
                    })
                  : ''}
                .
              </Text>
              <Group justify="flex-end">
                <Button component={Link} to="/apps/practice-log" variant="default" onClick={close}>
                  {t('trick.openThePracticeLog', 'Open the practice log')}
                </Button>
                <Button onClick={close}>{t('common:done', 'Done')}</Button>
              </Group>
            </Stack>
          ) : null}
        </Stepper.Completed>
      </Stepper>
    </Modal>
  )
}
