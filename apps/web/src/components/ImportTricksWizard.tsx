import {
  Alert,
  Anchor,
  Badge,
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
} from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../api/auth'
import { commitPracticeImport, previewPracticeImport } from '../api/importing'
import { statsQueries } from '../api/stats'
import { tagQueries } from '../api/tags'
import { goalQueries } from '../api/goals'
import { trickQueries } from '../api/tricks'
import type { ImportPlan, ImportResult, ImportTrick } from '../api/types'
import { UploadIcon } from '../icons'
import { formatMetricValue } from '../lib/duration'
import { achievedColor, dangerColor, neutralColor, warningColor } from '../colors'
import { useIsMobile } from '../hooks/useIsMobile'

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
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const preview = useMutation({
    mutationFn: async (f: File) =>
      previewPracticeImport(await f.text(), Intl.DateTimeFormat().resolvedOptions().timeZone),
    onSuccess: (plan) => {
      setError(null)
      onPlanned(plan)
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <Stack gap="sm">
      <Text size="sm">
        Bring in the records you keep on{' '}
        <Anchor href="https://juggling-records.com" target="_blank" rel="noreferrer">
          juggling-records.com
        </Anchor>{' '}
        or The Juggling Edge: export them there as a CSV file and pick it here. Each record becomes
        a practice log, and tricks you don't have yet are added to your library, their siteswap
        guessed from the name where it says.
      </Text>
      <Text size="sm" c="dimmed">
        You'll see everything before anything is added.
      </Text>
      <FileInput
        label="CSV file"
        placeholder="Pick a file"
        accept=".csv,text/csv"
        leftSection={<UploadIcon size={14} />}
        value={file}
        onChange={setFile}
        clearable
      />
      <TextInput
        label="Tag for new tricks"
        description="To find them again in your library; leave empty for none"
        value={tag}
        onChange={(e) => onTagChange(e.currentTarget.value)}
      />
      {error ? (
        <Alert color={dangerColor} title="Could not read the file">
          {error}
        </Alert>
      ) : null}
      <Group justify="flex-end">
        <Button
          onClick={() => file && preview.mutate(file)}
          disabled={!file}
          loading={preview.isPending}
        >
          Review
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
  const [error, setError] = useState<string | null>(null)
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
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <Stack gap="sm">
      <Text size="sm">
        {created} new {created === 1 ? 'trick' : 'tricks'}
        {tag.trim() ? ` (tagged "${tag.trim()}")` : ''}, {chosen.length - created} already in your
        library, {logs} results to log.
        {duplicates > 0
          ? ` ${duplicates} ${duplicates === 1 ? 'result is' : 'results are'} logged already and left out.`
          : ''}
      </Text>
      {plan.skipped.length > 0 ? (
        <Alert
          color={warningColor}
          variant="light"
          title={`${plan.skipped.length} ${plan.skipped.length === 1 ? 'row' : 'rows'} can't be imported`}
        >
          <List size="xs">
            {plan.skipped.slice(0, 5).map((s) => (
              <List.Item key={s.line}>
                Line {s.line}: {s.reason}
              </List.Item>
            ))}
            {plan.skipped.length > 5 ? (
              <List.Item>and {plan.skipped.length - 5} more</List.Item>
            ) : null}
          </List>
        </Alert>
      ) : null}
      <ScrollArea.Autosize mah="55vh">
        <Table verticalSpacing={4} stickyHeader>
          <Table.Thead>
            <Table.Tr>
              <Table.Th w={30} />
              <Table.Th>Trick</Table.Th>
              <Table.Th w={140}>Siteswap</Table.Th>
              <Table.Th>Results</Table.Th>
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
                      aria-label={`Import ${row.name}`}
                      checked={row.include}
                      onChange={(e) => update(i, { include: e.currentTarget.checked })}
                    />
                  </Table.Td>
                  <Table.Td>
                    {existing ? (
                      <Group gap={6} wrap="nowrap">
                        <Text size="sm">{row.trick.existingName || row.name}</Text>
                        <Badge size="xs" variant="light" color={neutralColor}>
                          In library
                        </Badge>
                      </Group>
                    ) : (
                      <Group gap={6} wrap="nowrap">
                        <TextInput
                          size="xs"
                          aria-label="Name"
                          value={row.name}
                          onChange={(e) => update(i, { name: e.currentTarget.value })}
                          flex={1}
                        />
                        <Badge size="xs" variant="light" color={achievedColor}>
                          New
                        </Badge>
                      </Group>
                    )}
                  </Table.Td>
                  <Table.Td>
                    {existing ? (
                      <Text size="sm">{row.siteswap}</Text>
                    ) : (
                      <TextInput
                        size="xs"
                        aria-label={`Siteswap of ${row.name}`}
                        placeholder="none"
                        value={row.siteswap}
                        onChange={(e) => update(i, { siteswap: e.currentTarget.value })}
                      />
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Text size="xs">
                      {pending} {pending === 1 ? 'log' : 'logs'}
                      {pending < row.trick.logs.length
                        ? ` (${row.trick.logs.length - pending} already logged)`
                        : ''}
                      {row.trick.videos.length > 0
                        ? `, ${row.trick.videos.length} ${row.trick.videos.length === 1 ? 'video' : 'videos'}`
                        : ''}
                    </Text>
                    <Text size="xs" c="dimmed">
                      best {bestResults(row.trick)}
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )
            })}
          </Table.Tbody>
        </Table>
      </ScrollArea.Autosize>
      {error ? (
        <Alert color={dangerColor} title="Could not import">
          {error}
        </Alert>
      ) : null}
      <Group justify="space-between">
        <Button variant="default" onClick={onBack}>
          Back
        </Button>
        <Button
          onClick={() => commit.mutate()}
          loading={commit.isPending}
          disabled={chosen.length === 0}
        >
          Import {chosen.length} {chosen.length === 1 ? 'trick' : 'tricks'}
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
  // Too much to fit a centered box on a phone: full screen there.
  const fullScreen = useIsMobile()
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
      title="Import tricks and records"
      size="xl"
      fullScreen={fullScreen}
    >
      <Stepper active={step} size="sm" allowNextStepsSelect={false}>
        <Stepper.Step label="Upload" description="A CSV export">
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
        <Stepper.Step label="Review" description="What gets added">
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
                Added {result.tricksCreated} new {result.tricksCreated === 1 ? 'trick' : 'tricks'}{' '}
                and {result.logsAdded} {result.logsAdded === 1 ? 'log' : 'logs'}
                {result.tricksUpdated > 0
                  ? `, ${result.tricksUpdated} of them to tricks you had`
                  : ''}
                {result.linksAdded > 0
                  ? `, with ${result.linksAdded} ${result.linksAdded === 1 ? 'video' : 'videos'}`
                  : ''}
                .
              </Text>
              <Group justify="flex-end">
                <Button component={Link} to="/apps/practice-log" variant="default" onClick={close}>
                  Open the practice log
                </Button>
                <Button onClick={close}>Done</Button>
              </Group>
            </Stack>
          ) : null}
        </Stepper.Completed>
      </Stepper>
    </Modal>
  )
}
