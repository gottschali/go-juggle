import { Container } from '@mantine/core'
import about from '../content/about.md?raw'
import changelog from '../content/changelog.md?raw'
import jif from '../content/jif.md?raw'
import privacy from '../content/privacy.md?raw'
import watch from '../content/watch.md?raw'
import { FeedbackSection } from '../components/FeedbackForm'
import { KofiSection } from '../components/KofiEmbed'
import { MarkdownContent } from '../components/MarkdownContent'
import { SupportedBy } from '../components/SupportedBy'
import { InstagramEmbed } from '../components/VideoEmbed'
import { useTranslation } from 'react-i18next'

/**
 * The static pages, written in Markdown under src/content. The content is
 * ours and bundled with the app, so its HTML is trusted.
 */
const staticPages = { about, changelog, jif, privacy, watch } as const

type StaticPageName = keyof typeof staticPages

/**
 * One static page, rendered from its Markdown. The about page ends with a
 * juggling video, who supports Go Juggle and the feedback form; the
 * smartwatch concept page with the feedback form.
 */
export default function StaticPage({ name }: { name: StaticPageName }) {
  const { t } = useTranslation()
  return (
    <Container size="sm" py="md">
      <MarkdownContent markdown={staticPages[name]} />
      {name === 'about' ? (
        <>
          <InstagramEmbed postId="Dbk8tuHool_" title={t('help.jugglingInstagram')} />
          <SupportedBy />
          <KofiSection />
          <FeedbackSection />
        </>
      ) : name === 'watch' ? (
        <FeedbackSection />
      ) : null}
    </Container>
  )
}
