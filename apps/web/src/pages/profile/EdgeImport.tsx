import { Alert, Anchor, Button, FileInput, Paper, Stack, Switch, Text, Title } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { edgeQueries, importEdgeAttendance, type EdgeImportResult } from '../../api/edge'
import { ErrorAlert } from '../../components/ErrorAlert'
import { dangerColor, warningColor } from '../../colors'
import { UploadIcon } from '../../icons'
import { EdgeCsvError, parseConnectionsCsv } from '../../lib/edgeCsv'
import { useTranslation, Trans } from 'react-i18next'
import i18next from 'i18next'
import { listParts, failedText } from '../../lib/translationText'

const MY_DATA_URL = 'https://jugglingedge.com/mydata.php'

const eventCount = (n: number) => i18next.t('profile.edgeImport.countJugglingEdge', { count: n })

function Summary({ result }: { result: EdgeImportResult }) {
  const { t } = useTranslation()
  const waiting = result.total - result.placed
  return (
    <Alert
      color={waiting > 0 ? warningColor : undefined}
      title={
        waiting > 0
          ? t('profile.edgeImport.importedWaitingNot', { waiting })
          : t('profile.edgeImport.imported')
      }
    >
      <Text size="sm">
        {t('common.sentence', {
          text: listParts([
            eventCount(result.total),
            t('profile.edgeImport.placedMap', { placed: result.placed }),
            result.changed > 0 && t('profile.edgeImport.changedNew', { changed: result.changed }),
            result.skippedHidden > 0 &&
              t('profile.edgeImport.skippedHidden', { skippedHidden: result.skippedHidden }),
            result.removed > 0 && t('profile.edgeImport.removed', { removed: result.removed }),
          ]),
        })}
      </Text>
      {waiting > 0 && <Text size="sm">{t('profile.edgeImport.pending')}</Text>}
    </Alert>
  )
}

/**
 * Says how many imported Juggling Edge events are not on the practice map yet, so missing
 * pins don't read as a failed import. Renders nothing when every event is placed.
 */
function PendingNotice() {
  const { t } = useTranslation()
  const summary = useQuery(edgeQueries.summary())
  const waiting = summary.data ? summary.data.total - summary.data.placed : 0
  if (waiting <= 0) return null
  return (
    <Alert
      color={warningColor}
      title={t('profile.edgeImport.eventCountNotMap', {
        eventCount: eventCount(waiting),
      })}
    >
      <Text size="sm">{t('profile.edgeImport.pending')}</Text>
    </Alert>
  )
}

/**
 * Imports the user's Juggling Edge event attendance onto their private practice map.
 * The CSV is read in the browser; only each event's id, role and hide flag are sent.
 */
export function EdgeImport() {
  const { t } = useTranslation()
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
          <Title order={4}>{t('profile.edgeImport.importEventsJuggling')}</Title>
          <Text size="sm" c="dimmed">
            <Trans
              i18nKey="profile.edgeImport.downloadConnectionsData"
              components={{
                b: <b />,
                anchor: (
                  <Anchor href={MY_DATA_URL} target="_blank" rel="noreferrer">
                    {' '}
                  </Anchor>
                ),
              }}
            />
          </Text>
          <FileInput
            aria-label={t('profile.edgeImport.connectionsFile')}
            placeholder={t('profile.edgeImport.chooseFile')}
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
            label={t('profile.edgeImport.includeEventsHid')}
          />
          <Switch
            checked={replace}
            onChange={(e) => setReplace(e.currentTarget.checked)}
            label={t('profile.edgeImport.replaceEarlierEdge')}
            description={t('profile.edgeImport.removesEdgeEvents')}
          />
          <Button
            leftSection={<UploadIcon />}
            disabled={!file}
            loading={upload.isPending}
            onClick={() => upload.mutate()}
          >
            {t('common.import')}
          </Button>
          {parseError && <Alert color={dangerColor}>{parseError}</Alert>}
          {upload.isError && !parseError && (
            <ErrorAlert error={upload.error} title={failedText('import')} />
          )}
          {upload.data && <Summary result={upload.data} />}
          <Text size="xs" c="dimmed">
            {t('profile.edgeImport.dashedPinsApproximate')}
          </Text>
        </Stack>
      </Paper>
    </>
  )
}
