import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { createServer, type Plugin, type ResolvedConfig } from 'vite'

// What the build does so that a page is there to read, and answers a tap, soon
// on a phone. Each step rewrites what Vite or a library puts out, and fails the
// build when it no longer finds what it rewrites, as after an upgrade.

/**
 * Each Phosphor icon brings the shapes of all six weights. This leaves out the
 * ones the app does not use, more than half of an icon's size. The lint rule
 * gojuggle/icon-weight keeps the app to the rest.
 */
export const iconWeights = (): Plugin => ({
  name: 'icon-weights',
  apply: 'build',
  transform: {
    filter: { id: /@phosphor-icons\/react\/dist\/defs\/\w+\.es\.js$/ },
    handler(code, id) {
      // PlzIcon, the one duotone icon.
      const unused = id.endsWith('/MapPin.es.js') ? 'thin|light' : 'thin|light|duotone'
      const kept = code.replace(
        new RegExp(`^  \\[\\n    "(?:${unused})",\\n[^]*?\\n  \\],?\\n`, 'gm'),
        '',
      )
      if (kept === code) this.error(`found no icon weights in ${id}`)
      return { code: kept, map: null }
    },
  },
})

/**
 * What every page starts with, in a few files instead of one of over a
 * megabyte: the browser compiles them side by side, and after a deploy a
 * visitor fetches again only what changed, which is seldom the libraries.
 * The stylesheets stay one file, as the first paint waits for each.
 */
const startupChunk = (name: string, test: RegExp) => ({ name, test, tags: ['$initial' as const] })
export const startupChunks = [
  startupChunk('react', /node_modules\/(react|react-dom|scheduler)\/.*js$/),
  startupChunk('mantine', /node_modules\/(@mantine|@floating-ui)\/.*js$/),
  startupChunk('vendor', /node_modules\/.*js$/),
  startupChunk('texts', /src\/locales\//),
  {
    // The entry stays on its own, to run after all this (startInSteps).
    ...startupChunk('app', /\/(src|packages)\/(?!main\.tsx)|virtual:|preload-helper|\.css$/),
    // Else icons.ts, which names every page's icons, brings them all.
    includeDependenciesRecursively: false,
  },
]

/**
 * Runs each startup file from a script of its own, in the order the entry
 * imports them, where a preload would leave the entry to run them all at
 * once: in between, a phone can answer a tap.
 */
export const startInSteps = (): Plugin => ({
  name: 'start-in-steps',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(html) {
      const entry = /^.*<script type="module"[^>]*><\/script>\n/m.exec(html)?.[0]
      if (!entry) throw new Error('index.html has no module script')
      const preload = /<link rel="modulepreload" crossorigin href="([^"]*)">/g
      const steps = html
        .replace(entry, '')
        .replace(preload, '<script type="module" crossorigin src="$1"></script>')
      return steps.replace('</head>', () => `${entry}</head>`)
    },
  },
})

/**
 * Mantine's useId without the second id. It takes React's, then swaps it for a
 * random one once mounted, which renders every input, menu, tab and tooltip
 * twice, the first time a page shows it and in one long task.
 */
export const singleId = (): Plugin => ({
  name: 'single-id',
  apply: 'build',
  transform: {
    filter: { id: /@mantine\/hooks\/esm\/use-id\/use-id\.mjs$/ },
    handler(code) {
      if (!code.includes('setUuid(randomId())')) this.error("Mantine's useId has changed")
      return {
        code: `import { useId as useReactId } from 'react'
export function useId(staticId) {
  const id = useReactId()
  return typeof staticId === 'string' ? staticId : \`mantine-\${id.replace(/:/g, '')}\`
}
`,
        map: null,
      }
    },
  },
})

export const LANDING_FILE = 'landing.html'

/**
 * Writes the pages' first screens (src/prerender.tsx) into the build: into
 * index.html, and copies of it for the pages that have their own, which the Go
 * server sends instead (internal/web/router.go). They paint once the
 * stylesheet is there rather than the bundle. `content` are the plugins behind
 * the virtual modules those pages read.
 */
export const prerender = (content: Plugin[]): Plugin => {
  let config: ResolvedConfig
  return {
    name: 'prerender',
    apply: (_config, { command, mode }) => command === 'build' && mode === 'production',
    configResolved(resolved) {
      config = resolved
    },
    async writeBundle({ dir }, bundle) {
      const index = path.join(dir!, 'index.html')
      // Storybook's build runs these plugins too, without the app's page.
      if (!existsSync(index)) return
      const server = await createServer({
        configFile: false,
        root: config.root,
        base: config.base,
        define: config.define,
        css: { postcss: config.css.postcss },
        plugins: [react(), ...content],
        appType: 'custom',
        logLevel: 'warn',
        optimizeDeps: { noDiscovery: true },
        server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      })
      try {
        const { prerenderPages } = (await server.ssrLoadModule('/src/prerender.tsx')) as {
          prerenderPages: () => Promise<
            { file: string; html: string; load?: () => Promise<unknown> }[]
          >
        }
        const root = '<div id="root">'
        const html = readFileSync(index, 'utf8')
          // The page is there to read once the stylesheet is, which the app's
          // files would share the connection with.
          .replaceAll(/<script type="module"/g, '$& fetchpriority="low"')
          .replace('<script ', `<script src="${config.base}first-paint.js"></script>\n    <script `)
        if (!html.includes(root)) throw new Error(`index.html has no ${root}`)
        // startInSteps found none of them: Vite writes its preloads differently now.
        if (html.includes('rel="modulepreload"'))
          throw new Error('index.html preloads a startup file instead of running it')
        const chunks = Object.values(bundle).filter((file) => file.type === 'chunk')

        // A page's own styles and code, which the app imports once it runs:
        // asked for along with the app instead.
        const preloads = (load: () => Promise<unknown>) => {
          const source = /import__\("([^"]+)"/.exec(load.toString())?.[1]
          const page = chunks.find((chunk) => chunk.moduleIds.includes(config.root + source))
          if (!page) throw new Error(`no chunk for ${load.toString()}`)
          const scripts = new Set<string>()
          const styles = new Set<string>()
          const want = (name: string) => {
            const chunk = chunks.find(({ fileName }) => fileName === name)
            if (!chunk || scripts.has(name) || html.includes(name)) return
            scripts.add(name)
            for (const css of chunk.viteMetadata?.importedCss ?? []) styles.add(css)
            chunk.imports.forEach(want)
          }
          want(page.fileName)
          const link = (attributes: string) => (name: string) =>
            `  <link rel="${attributes} crossorigin href="${config.base}${name}">\n`
          return [
            ...[...styles].map(link('stylesheet"')),
            ...[...scripts].map(link('modulepreload" fetchpriority="low"')),
          ].join('')
        }

        // The pages were rendered with the addresses of the source's images.
        const images = Object.values(bundle).flatMap((file) =>
          file.type === 'asset'
            ? file.originalFileNames.map((source) => [source, file.fileName] as const)
            : [],
        )
        const withImages = (page: string) => {
          for (const [source, file] of images)
            page = page.replaceAll(`"${config.base}${source}"`, `"${config.base}${file}"`)
          if (page.includes('="/src/'))
            throw new Error('a prerendered page has an image the build does not')
          return page
        }

        for (const page of await prerenderPages()) {
          const file = path.join(dir!, page.file)
          mkdirSync(path.dirname(file), { recursive: true })
          const { load } = page
          writeFileSync(
            file,
            html
              .replace('</head>', () => `${load ? preloads(load) : ''}</head>`)
              // Marks a page that has more to read than the shell (main.tsx).
              .replace(
                root,
                () => `<div id="root"${load ? ' data-page' : ''}>${withImages(page.html)}`,
              ),
          )
        }
      } finally {
        await server.close()
      }
    },
  }
}
