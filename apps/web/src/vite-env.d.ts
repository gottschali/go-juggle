/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** The Launch Handler API (Chromium only), which TypeScript's DOM types leave out. */
interface Window {
  readonly launchQueue?: {
    setConsumer(
      consumer: (params: { readonly files?: readonly FileSystemFileHandle[] }) => void,
    ): void
  }
}

/** The build's version: a git tag description such as "v1.2.0-3-gabc1234", or "dev". */
declare const __APP_VERSION__: string
/** The full commit SHA the build was made from, "" when unknown. */
declare const __APP_COMMIT__: string
/** When the bundle was built, as an ISO timestamp. */
declare const __APP_BUILD_TIME__: string

/** The glossary's terms, read and checked by vite.config.ts's `glossary` plugin. */
declare module 'virtual:glossary' {
  const terms: (Omit<import('./lib/glossaryEntry').GlossaryTerm, 'icon'> & {
    icon?: import('./icons').Icon
  })[]
  export default terms
}

/** The help articles' previews, read and checked by vite.config.ts's `help` plugin. */
declare module 'virtual:help-articles' {
  const articles: (Omit<import('./lib/helpArticle').HelpArticleInfo, 'icon'> & {
    icon: import('./icons').Icon
  })[]
  export default articles
}

/** The help articles' topics (file names), from vite.config.ts's `help` plugin. */
declare module 'virtual:help-topics' {
  const topics: string[]
  export default topics
}

/** The blog's posts and authors, read and checked by vite.config.ts's `blog` plugin. */
declare module 'virtual:blog' {
  /** Every post a build shows; the dev server adds drafts and posts still to come. */
  export const posts: import('./lib/blogPost').BlogPostInfo[]
  /** The registered authors (src/content/blog/authors.ts), each avatar as its URL. */
  export const authors: import('./lib/blogPost').BlogAuthor[]
  /**
   * Each post's text below its front matter, by slug: a chunk of its own.
   * `images` maps each image path the text writes to the URL it is served at.
   */
  export const sources: Record<
    string,
    () => Promise<{ markdown: string; images: Record<string, string> }>
  >
}
