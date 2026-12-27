import { Button, Container, FileButton, Stack, Text, Title } from '@mantine/core'
import { JifError, jifToSiteswap, parseJif } from '@gojuggle/jif-io'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { UploadIcon } from '../icons'
import { siteswapInfoHref } from '../lib/routes'

/**
 * Opens a JIF file on Siteswap Info. The installed app is the system's
 * handler for .jif files (file_handlers in vite.config.ts), which start it
 * here with the file in the launch queue; without one, the page asks for it.
 */
export default function OpenJifPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const resetFile = useRef<() => void>(null)
  const [problem, setProblem] = useState<'notJif' | 'unsupported' | 'unreadable' | null>(null)

  const open = useCallback(
    async (getFile: () => Promise<File>) => {
      setProblem(null)
      try {
        const siteswap = jifToSiteswap(parseJif(await (await getFile()).text()))
        if (siteswap) void navigate(siteswapInfoHref(siteswap), { replace: true })
        else setProblem('unsupported')
      } catch (err) {
        setProblem(err instanceof JifError ? 'notJif' : 'unreadable')
      }
    },
    [navigate],
  )

  useEffect(() => {
    // Chromium on desktop only, where file_handlers works too. The queue
    // keeps the launch until a consumer is set, and hands it over once.
    window.launchQueue?.setConsumer(({ files }) => {
      const handle = files?.[0]
      if (handle) void open(() => handle.getFile())
    })
  }, [open])

  return (
    <Container size="xs">
      <Stack align="flex-start">
        <Title order={2}>{t('openJif.title')}</Title>
        {problem ? (
          <Text role="alert">{t(`openJif.${problem}`)}</Text>
        ) : (
          <Text>{t('openJif.intro')}</Text>
        )}
        {/* No accept: a phone's picker may not know .jif and grey the files out. */}
        <FileButton
          resetRef={resetFile}
          onChange={(file) => {
            if (!file) return
            void open(() => Promise.resolve(file))
            // Or choosing the same file again, once mended, changes nothing.
            resetFile.current?.()
          }}
        >
          {(props) => (
            <Button {...props} leftSection={<UploadIcon size={18} />}>
              {t('openJif.choose')}
            </Button>
          )}
        </FileButton>
      </Stack>
    </Container>
  )
}
