import { Alert, Anchor, Button, FileInput, Paper, Stack, Switch, Text, Title } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { edgeQueries, importEdgeAttendance, type EdgeImportResult } from '../../api/edge'
import { ErrorAlert } from '../../components/ErrorAlert'
import { dangerColor } from '../../colors'
import { UploadIcon } from '../../icons'
import { EdgeCsvError, parseConnectionsCsv } from '../../lib/edgeCsv'

const MY_DATA_URL = 'https://jugglingedge.com/mydata.php'

function Summary({ result }: { result: EdgeImportResult }) {
  const waiting = result.total - result.placed
  return (
    <Alert title="Imported">
      <Text size="sm">
        {result.total} Juggling Edge events, {result.placed} on your map
        {result.changed > 0 && `, ${result.changed} new or changed`}
        {result.skippedHidden > 0 && `, ${result.skippedHidden} hidden on Edge left out`}
        {result.removed > 0 && `, ${result.removed} removed`}.
      </Text>
      {waiting > 0 && (
        <Text size="sm" c="dimmed">
          The other {waiting} appear once our event index has them. That can take a few days.
        </Text>
      )}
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
      if (!file) throw new EdgeCsvError('Choose MyConnections.csv first.')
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
    <Paper p="sm">
      <Stack gap="xs" align="flex-start">
        <Title order={4}>Import events from Juggling Edge</Title>
        <Text size="sm" c="dimmed">
          Download <b>MyConnections.csv</b> from{' '}
          <Anchor href={MY_DATA_URL} target="_blank" rel="noreferrer">
            your data page on Juggling Edge
          </Anchor>{' '}
          and choose it here. The file is read in your browser and only the event number, your role
          and whether you hid it are sent. Nothing else leaves your device, and you never need
          MyProfile.csv. The pins are private to you.
        </Text>
        <FileInput
          aria-label="MyConnections.csv"
          placeholder="MyConnections.csv"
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
  )
}
