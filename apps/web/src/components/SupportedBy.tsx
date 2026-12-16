import { Anchor, Image, Stack, Text, Title } from '@mantine/core'
import { useTranslation } from 'react-i18next'

const SPH_URL = 'https://sph.ethz.ch'

/**
 * Who supports Go Juggle: the ETH Student Project House, whose logo every
 * project it supports shows on its website. Its usage rules: the black
 * logotype on the white torn paper on a coloured or dark layout, the white
 * logotype on the black paper on a white one, never stretched or
 * recoloured. So the light theme gets the black paper and the dark theme
 * the white one (public/brand, cropped from SPH's own SVGs).
 */
export function SupportedBy() {
  const { t } = useTranslation()
  const alt = t('ui.ethStudentProjectHouse', 'ETH Student Project House')
  return (
    <Stack gap="xs" mt="xl">
      <Title order={2}>{t('ui.supportedBy', 'Supported by')}</Title>
      <Text>
        {t(
          'ui.goJuggleIsSupportedByTheEthStudent',
          'Go Juggle is supported by the ETH Student Project House, which helps ETH students build their own projects.',
        )}
      </Text>
      <Anchor
        href={SPH_URL}
        target="_blank"
        rel="noreferrer"
        w="fit-content"
        // A picture: the external arrow would sit on a line of its own under it.
        className="no-external-indicator"
      >
        <Image src="/brand/sph-logo-on-light.svg" alt={alt} w={220} h="auto" darkHidden />
        <Image src="/brand/sph-logo-on-dark.svg" alt={alt} w={220} h="auto" lightHidden />
      </Anchor>
    </Stack>
  )
}
