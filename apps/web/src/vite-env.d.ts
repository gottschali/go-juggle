/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** The build's version: a git tag description such as "v1.2.0-3-gabc1234", or "dev". */
declare const __APP_VERSION__: string
/** The full commit SHA the build was made from, "" when unknown. */
declare const __APP_COMMIT__: string
/** When the bundle was built, as an ISO timestamp. */
declare const __APP_BUILD_TIME__: string

/** The glossary's terms, read and checked by vite.config.ts's `glossary` plugin. */
declare module 'virtual:glossary' {
  const terms: import('./lib/glossaryEntry').GlossaryTerm[]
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
