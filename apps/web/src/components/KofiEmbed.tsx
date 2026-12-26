import { Anchor, Button, Paper, Stack, Text, Title, type MantineSize } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DonateIcon } from '../icons'
import { LazyModal } from './LazyModal'

/** Go Juggle's Ko-fi page. */
export const KOFI_URL = 'https://ko-fi.com/gojuggle'
const KOFI_EMBED_URL = `${KOFI_URL}/?hidefeed=true&widget=true&embed=true&preview=true`

/**
 * Ko-fi's donation panel in an iframe, loaded only when the visitor asks for
 * it: until then nothing is fetched from Ko-fi, matching InstagramEmbed and
 * the privacy page's opt-in rule. The server's Content-Security-Policy allows
 * frames from ko-fi.com for it.
 */
export function KofiEmbed() {
  const { t } = useTranslation()
  const [loaded, setLoaded] = useState(false)
  return (
    <Paper p="sm" maw={420}>
      {loaded ? (
        <Stack gap="xs">
          <iframe
            src={KOFI_EMBED_URL}
            title={t('app.kofi.title')}
            style={{
              width: '100%',
              height: 712,
              border: 0,
              display: 'block',
              background: 'var(--mantine-color-white)',
              borderRadius: 'var(--mantine-radius-sm)',
            }}
          />
          <Anchor href={KOFI_URL} target="_blank" rel="noreferrer" size="sm">
            {t('app.kofi.openLink')}
          </Anchor>
        </Stack>
      ) : (
        <Stack gap="xs" align="flex-start">
          <Text size="sm" c="dimmed">
            {t('app.kofi.privacyNote')}
          </Text>
          <Button size="xs" leftSection={<DonateIcon size={14} />} onClick={() => setLoaded(true)}>
            {t('app.kofi.loadEmbed')}
          </Button>
          <Anchor href={KOFI_URL} target="_blank" rel="noreferrer" size="sm">
            {t('app.kofi.openLink')}
          </Anchor>
        </Stack>
      )}
    </Paper>
  )
}

/**
 * KofiEmbed under its own heading, for the About page beside SupportedBy and
 * FeedbackSection.
 */
export function KofiSection() {
  const { t } = useTranslation()
  return (
    <Stack gap="xs" mt="xl" id="support">
      <Title order={2}>{t('app.kofi.title')}</Title>
      <Text>{t('app.kofi.description')}</Text>
      <KofiEmbed />
    </Stack>
  )
}

/** KofiEmbed in a dialog, opened from the sidebar footer or settings. */
export function KofiModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <LazyModal opened={opened} onClose={onClose} title={t('app.kofi.title')}>
      <Stack gap="sm">
        <Text size="sm">{t('app.kofi.description')}</Text>
        <KofiEmbed />
      </Stack>
    </LazyModal>
  )
}

/**
 * A subtle link-styled button with the coffee icon that opens KofiModal, for
 * the sidebar footer and settings.
 */
export function KofiButton({
  size = 'xs',
  dimmed = false,
}: {
  size?: MantineSize
  dimmed?: boolean
}) {
  const { t } = useTranslation()
  const [opened, { open, close }] = useDisclosure(false)
  return (
    <>
      <Anchor
        component="button"
        type="button"
        size={size}
        c={dimmed ? 'dimmed' : undefined}
        onClick={open}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
      >
        <DonateIcon size={size === 'xs' ? 13 : 15} aria-hidden="true" />
        <span>{t('app.kofi.support')}</span>
      </Anchor>
      <KofiModal opened={opened} onClose={close} />
    </>
  )
}
