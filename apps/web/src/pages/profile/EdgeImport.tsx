import { Alert, Anchor, Button, FileInput, Paper, Stack, Switch, Text, Title } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { edgeQueries, importEdgeAttendance, type EdgeImportResult } from '../../api/edge'
import { ErrorAlert } from '../../components/ErrorAlert'
import { dangerColor, warningColor } from '../../colors'
import { UploadIcon } from '../../icons'
import { EdgeCsvError, parseConnectionsCsv } from '../../lib/edgeCsv'

const MY_DATA_URL = 'https://jugglingedge.com/mydata.php'

const PENDING_TEXT =
  'Events appear on the map once our event index has them and knows where they took place. That can take a few days.'

const eventCount = (n: number) => `${n} Juggling Edge ${n === 1 ? 'event' : 'events'}`

function Summary({ result }: { result: EdgeImportResult }) {
  const waiting = result.total - result.placed
  return (
    <Alert
      color={waiting > 0 ? warningColor : undefined}
      title={waiting > 0 ? `Imported, ${waiting} not on your map yet` : 'Imported'}
    >
      <Text size="sm">
        {eventCount(result.total)}, {result.placed} on your map
        {result.changed > 0 && `, ${result.changed} new or changed`}
        {result.skippedHidden > 0 && `, ${result.skippedHidden} hidden on Edge left out`}
        {result.removed > 0 && `, ${result.removed} removed`}.
      </Text>
      {waiting > 0 && <Text size="sm">{PENDING_TEXT}</Text>}
    </Alert>
  )
}

/**
 * Says how many imported Juggling Edge events are not on the practice map yet, so missing
 * pins don't read as a failed import. Renders nothing when every event is placed.
 */
function PendingNotice() {
  const summary = useQuery(edgeQueries.summary())
  const waiting = summary.data ? summary.data.total - summary.data.placed : 0
  if (waiting <= 0) return null
  return (
    <Alert color={warningColor} title={`${eventCount(waiting)} not on your map yet`}>
      <Text size="sm">{PENDING_TEXT}</Text>
    </Alert>
  )
}

/**
 * Imports the user's Juggling Edge event attendance onto their private practice map.
 * The CSV is read in the browser; only each event's id, role and hide flag are sent.
 */
export function EdgeImport() {
  const queryClient = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [includeHidden, setIncludeHidden] = useState(false)
  const [replace, setReplace] = useState(false)
  const [parseError, setParseError] = useState<string>()

  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new EdgeCsvError('Choose the My connections file first.')
      const { rows } = parseConnectionsCsv(await file.text())
      return importEdgeAttendance({ rows, includeHidden, replace })
    },
    onError: (error) => setParseError(error instanceof EdgeCsvError ? error.message : undefined),
    onSuccess: () => {
      setParseError(undefined)
      void queryClient.invalidateQueries({ queryKey: edgeQueries.all() })
    },
  })

  return (
    <>
      {!upload.data && <PendingNotice />}
      <Paper p="sm">
        <Stack gap="xs" align="flex-start">
          <Title order={4}>Import events from Juggling Edge</Title>
          <Text size="sm" c="dimmed">
            Download <b>My connections</b> from{' '}
            <Anchor href={MY_DATA_URL} target="_blank" rel="noreferrer">
              your data page on Juggling Edge
            </Anchor>{' '}
            and choose the file here.
          </Text>
          <FileInput
            aria-label="My connections file"
            placeholder="Choose the file"
            accept=".csv,text/csv"
            value={file}
            onChange={(f) => {
              setFile(f)
              setParseError(undefined)
              upload.reset()
            }}
          />
          <Switch
            checked={includeHidden}
            onChange={(e) => setIncludeHidden(e.currentTarget.checked)}
            label="Include events I hid on Edge"
          />
          <Switch
            checked={replace}
            onChange={(e) => setReplace(e.currentTarget.checked)}
            label="Replace my earlier Edge import"
            description="Removes Edge events that are not in this file. Pins you set yourself stay."
          />
          <Button
            leftSection={<UploadIcon />}
            disabled={!file}
            loading={upload.isPending}
            onClick={() => upload.mutate()}
          >
            Import
          </Button>
          {parseError && <Alert color={dangerColor}>{parseError}</Alert>}
          {upload.isError && !parseError && (
            <ErrorAlert error={upload.error} title="Could not import" />
          )}
          {upload.data && <Summary result={upload.data} />}
          <Text size="xs" c="dimmed">
            Dashed pins are approximate: another year of the same event, or the country.
          </Text>
        </Stack>
      </Paper>
    </>
  )
}
