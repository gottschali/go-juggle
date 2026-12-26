import { execSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin'
import { playwright } from '@vitest/browser-playwright'
import { createServer, loadEnv, type Plugin, type ResolvedConfig } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import postcssPresetMantine from 'postcss-preset-mantine'
import postcssSimpleVars from 'postcss-simple-vars'
import { breakpointCssVariables } from './src/breakpoints.ts'
import { blogAuthors } from './src/content/blog/authors.ts'
import { checkGlossary, parseGlossaryEntry } from './src/lib/glossaryEntry.ts'
import {
  checkBlog,
  localImages,
  MAX_IMAGE_BYTES,
  parseBlogPost,
  type BlogPost,
  type BlogPostInfo,
} from './src/lib/blogPost.ts'
import { parseHelpArticle } from './src/lib/helpArticle.ts'

// https://vite.dev/config/
const normalizeBase = (value?: string) => {
  if (!value) {
    return '/'
  }
  const withLeadingSlash = value.startsWith('/') ? value : `/${value}`
  return withLeadingSlash.endsWith('/') ? withLeadingSlash : `${withLeadingSlash}/`
}

// The build's identity, shown in the app's sidebar. Builds without git
// (the Docker image: .git isn't in its context) pass APP_VERSION and
// GIT_SHA in; everything else asks git, falling back to "dev".
const git = (args: string) => {
  try {
    return execSync(`git ${args}`, { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim()
  } catch {
    return ''
  }
}

// The JIF JSON Schema (@gojuggle/jif-io's jif.schema.json) at
// /jif/schema.json, next to the format's page at /jif: served by the dev
// server, and emitted into the build for the Go server to serve.
const JIF_SCHEMA_PATH = 'jif/schema.json'
const jifSchema = (): Plugin => {
  const source = () =>
    readFileSync(createRequire(import.meta.url).resolve('@gojuggle/jif-io/jif.schema.json'), 'utf8')
  return {
    name: 'jif-schema',
    configureServer(server) {
      server.middlewares.use(`/${JIF_SCHEMA_PATH}`, (_req, res) => {
        res.setHeader('Content-Type', 'application/json')
        res.end(source())
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: JIF_SCHEMA_PATH, source: source() })
    },
  }
}

// The glossary's terms (src/content/glossary/*.md) as `virtual:glossary`:
// each term's id, title, aliases and one-line definition, but not its
// article, which the term's page loads on its own. Reading them here is
// the build-time check: a malformed term or a word naming two terms
// fails the build, and shows the dev server's error overlay.
const GLOSSARY_MODULE = 'virtual:glossary'
const ICONS_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'src/icons.ts')
/** Throws unless src/icons.ts (its source, `icons`) exports the icon `name`. */
const checkIcon = (icons: string, name: string, file: string) => {
  if (!new RegExp(`^export \\{ (\\w+ as )?${name} \\}`, 'm').test(icons))
    throw new Error(`${file}: src/icons.ts exports no ${name}`)
}
const glossary = (): Plugin => {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'src/content/glossary')
  const resolved = `\0${GLOSSARY_MODULE}`
  return {
    name: 'glossary',
    resolveId: (source) => (source === GLOSSARY_MODULE ? resolved : undefined),
    load(id) {
      if (id !== resolved) return
      this.addWatchFile(ICONS_FILE)
      const icons = readFileSync(ICONS_FILE, 'utf8')
      const terms = readdirSync(dir)
        .filter((file) => file.endsWith('.md'))
        .sort()
        .map((file) => {
          this.addWatchFile(path.join(dir, file))
          // The article stays out: the term's page loads it.
          const { id, title, aliases, short, hasMore, icon } = parseGlossaryEntry(
            file.slice(0, -'.md'.length),
            readFileSync(path.join(dir, file), 'utf8'),
          )
          if (icon) checkIcon(icons, icon, `glossary/${file}`)
          return { id, title, aliases, short, hasMore, icon }
        })
      checkGlossary(terms)
      // Each icon is imported by name, so only the terms' icons are bundled.
      const names = [...new Set(terms.flatMap((term) => (term.icon ? [term.icon] : [])))]
      return [
        names.length > 0 ? `import { ${names.join(', ')} } from ${JSON.stringify(ICONS_FILE)}` : '',
        `export default [${terms
          .map(
            ({ icon, ...rest }) => `{ ...${JSON.stringify(rest)}${icon ? `, icon: ${icon}` : ''} }`,
          )
          .join(', ')}]`,
      ].join('\n')
    },
    // A term added or deleted changes the list, not just one file in it.
    configureServer(server) {
      const reload = (file: string) => {
        if (!file.startsWith(dir)) return
        const module = server.moduleGraph.getModuleById(resolved)
        if (module) server.reloadModule(module)
      }
      server.watcher.on('add', reload)
      server.watcher.on('unlink', reload)
    },
  }
}

// The help articles' titles, icons and summaries
// (src/content/help/*.md) as `virtual:help-articles`, for the previews
// of links to them and the articles' headers, and just their topics as
// `virtual:help-topics`, which is all the first load needs to know which
// links get a preview. Each icon is imported from src/icons.ts by the name
// its front matter gives, so only those icons are bundled. Like the
// glossary's, reading them is the build-time check: a malformed article,
// or an icon src/icons.ts does not export, fails the build.
const HELP_MODULE = 'virtual:help-articles'
const HELP_TOPICS_MODULE = 'virtual:help-topics'
const help = (): Plugin => {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'src/content/help')
  const resolved = `\0${HELP_MODULE}`
  const resolvedTopics = `\0${HELP_TOPICS_MODULE}`
  return {
    name: 'help',
    resolveId: (source) =>
      source === HELP_MODULE
        ? resolved
        : source === HELP_TOPICS_MODULE
          ? resolvedTopics
          : undefined,
    load(id) {
      if (id === resolvedTopics) {
        const topics = readdirSync(dir)
          .filter((file) => file.endsWith('.md'))
          .sort()
          .map((file) => file.slice(0, -'.md'.length))
        return `export default ${JSON.stringify(topics)}`
      }
      if (id !== resolved) return
      this.addWatchFile(ICONS_FILE)
      const icons = readFileSync(ICONS_FILE, 'utf8')
      const articles = readdirSync(dir)
        .filter((file) => file.endsWith('.md'))
        .sort()
        .map((file) => {
          this.addWatchFile(path.join(dir, file))
          const { topic, title, icon, summary } = parseHelpArticle(
            file.slice(0, -'.md'.length),
            readFileSync(path.join(dir, file), 'utf8'),
          )
          checkIcon(icons, icon, `help/${file}`)
          return { topic, title, icon, summary }
        })
      const names = [...new Set(articles.map((article) => article.icon))]
      return [
        `import { ${names.join(', ')} } from ${JSON.stringify(ICONS_FILE)}`,
        `export default [${articles
          .map(({ icon, ...rest }) => `{ ...${JSON.stringify(rest)}, icon: ${icon} }`)
          .join(', ')}]`,
      ].join('\n')
    },
    // An article added or deleted changes the list, not just one file in it.
    configureServer(server) {
      const reload = (file: string) => {
        if (!file.startsWith(dir)) return
        for (const id of [resolved, resolvedTopics]) {
          const module = server.moduleGraph.getModuleById(id)
          if (module) server.reloadModule(module)
        }
      }
      server.watcher.on('add', reload)
      server.watcher.on('unlink', reload)
    },
  }
}

// The blog (src/content/blog/*.md) as `virtual:blog`: each post's front
// matter and reading time, plus a loader for its text below the front matter
// (`virtual:blog-body/<slug>`), which is a chunk of its own. The dev server
// has every post. A build leaves out drafts (private posts) and posts whose
// published day is still to come, so their text is not in the bundle: a
// scheduled post goes live with the first build on or after its day. Like
// the glossary's, reading the files is the build-time check: a malformed
// post, or one by an unregistered author, fails the build. So does an
// image a post shows (its cover, or one in its text) or an author's
// picture (`authors`, the registered authors) that is missing or
// over MAX_IMAGE_BYTES; each one is imported, so the build bundles it
// under assets/blog/ with a hashed name (BLOG_ASSETS) and the post gets its
// URL. A post's images ride with it: a draft's stay out of a build.
//
// A build also writes BLOG_PREVIEWS, each post's title, summary and cover,
// for the Go server to write a post's link preview tags into the page
// (internal/web/preview.go): a chat app fetching the link runs no
// JavaScript.
const BLOG_MODULE = 'virtual:blog'
const BLOG_PREVIEWS = 'blog-previews.json'
const BLOG_IMAGES_SOURCE = 'src/content/blog/images/'
const BLOG_ASSETS = 'assets/blog/'
const BLOG_BODY_PREFIX = 'virtual:blog-body/'
const blog = (): Plugin => {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'src/content/blog')
  const resolved = `\0${BLOG_MODULE}`
  let everything = false
  let base = '/'
  // The posts the build shows, for BLOG_PREVIEWS.
  let built: BlogPostInfo[] = []
  const markdownFiles = (folder: string) =>
    readdirSync(folder)
      .filter((file) => file.endsWith('.md'))
      .sort()
  const readPost = (slug: string) =>
    parseBlogPost(slug, readFileSync(path.join(dir, `${slug}.md`), 'utf8'))
  // The file an image's path names, checked to exist and to be small enough.
  // `where` names the file that shows it, for the error.
  const imageFile = (where: string, href: string) => {
    const file = path.join(dir, href)
    const fail = (message: string): never => {
      throw new Error(`blog/${where}: image "${href}" ${message}`)
    }
    if (!existsSync(file)) fail(`does not exist (add src/content/blog/${href})`)
    const size = statSync(file).size
    if (size > MAX_IMAGE_BYTES)
      fail(
        `is ${Math.round(size / 1024)} KB, over ${MAX_IMAGE_BYTES / 1024} KB: shrink it, as WebP`,
      )
    return file
  }
  return {
    name: 'blog',
    configResolved(config) {
      everything = config.command === 'serve'
      base = config.base
    },
    generateBundle(_, bundle) {
      // A cover's URL is its asset's, found by the file it was built from.
      const assetUrl = (source: string) => {
        for (const output of Object.values(bundle))
          if (output.type === 'asset' && output.originalFileNames.includes(source))
            return base + output.fileName
        return undefined
      }
      const previews = built.map((post) => {
        const image =
          post.image && assetUrl(`${BLOG_IMAGES_SOURCE}${post.image.slice('images/'.length)}`)
        return {
          slug: post.slug,
          title: post.title,
          summary: post.summary,
          published: post.published,
          ...(post.updated ? { updated: post.updated } : {}),
          ...(post.tags.length > 0 ? { tags: post.tags } : {}),
          ...(image ? { image, imageAlt: post.imageAlt } : {}),
        }
      })
      this.emitFile({ type: 'asset', fileName: BLOG_PREVIEWS, source: JSON.stringify(previews) })
    },
    resolveId: (source) =>
      source === BLOG_MODULE || source.startsWith(BLOG_BODY_PREFIX) ? `\0${source}` : undefined,
    load(id) {
      if (id.startsWith(`\0${BLOG_BODY_PREFIX}`)) {
        const slug = id.slice(`\0${BLOG_BODY_PREFIX}`.length)
        this.addWatchFile(path.join(dir, `${slug}.md`))
        const { body } = readPost(slug)
        const images = localImages(body)
        return [
          ...images.map(
            (href, i) => `import image${i} from ${JSON.stringify(imageFile(`${slug}.md`, href))}`,
          ),
          `export default { markdown: ${JSON.stringify(body)}, images: {${images
            .map((href, i) => `${JSON.stringify(href)}: image${i}`)
            .join(', ')}} }`,
        ].join('\n')
      }
      if (id !== resolved) return
      const posts: BlogPostInfo[] = markdownFiles(dir).map((file) => {
        this.addWatchFile(path.join(dir, file))
        // The body stays out: the post's page loads it.
        const info: Partial<BlogPost> & BlogPostInfo = readPost(file.slice(0, -'.md'.length))
        delete info.body
        return info
      })
      checkBlog(posts, blogAuthors)
      const today = new Date().toLocaleDateString('sv')
      const shown = posts.filter(
        (post) => everything || (post.visibility !== 'private' && post.published <= today),
      )
      built = shown
      // A cover is imported, its URL in place of the path the post wrote.
      const covers = shown.flatMap((post, i) =>
        post.image
          ? [`import cover${i} from ${JSON.stringify(imageFile(`${post.slug}.md`, post.image))}`]
          : [],
      )
      // An author's picture likewise.
      const avatars = blogAuthors.flatMap((author, i) =>
        author.avatar
          ? [`import avatar${i} from ${JSON.stringify(imageFile('authors.ts', author.avatar))}`]
          : [],
      )
      return [
        ...covers,
        ...avatars,
        `export const authors = [${blogAuthors
          .map((author, i) =>
            author.avatar
              ? `{ ...${JSON.stringify(author)}, avatar: avatar${i} }`
              : JSON.stringify(author),
          )
          .join(', ')}]`,
        `export const posts = [${shown
          .map((post, i) =>
            post.image ? `{ ...${JSON.stringify(post)}, image: cover${i} }` : JSON.stringify(post),
          )
          .join(', ')}]`,
        `export const sources = {${shown
          .map(
            ({ slug }) =>
              `${JSON.stringify(slug)}: () => import(${JSON.stringify(BLOG_BODY_PREFIX + slug)}).then((m) => m.default)`,
          )
          .join(', ')}}`,
      ].join('\n')
    },
    // A post added or deleted changes the lists, not just one file.
    configureServer(server) {
      const reload = (file: string) => {
        if (!file.startsWith(dir)) return
        const module = server.moduleGraph.getModuleById(resolved)
        if (module) server.reloadModule(module)
      }
      server.watcher.on('add', reload)
      server.watcher.on('unlink', reload)
    },
  }
}

// The build's identity at /version.json, for a running page to compare
// with its own (src/lib/appUpdate.ts) and for troubleshooting. Kept out of
// the service worker's caches, so it is always the deployed build's.
const VERSION_FILE = 'version.json'
const versionFile = (info: { version: string; commit: string; builtAt: string }): Plugin => ({
  name: 'version-file',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: VERSION_FILE, source: JSON.stringify(info) })
  },
})

// Tells Cloudflare's Rocket Loader, which juggle.ch sits behind, to leave the
// entry script alone. It would hold it back until its own script has run and
// hide it from the browser's preload scanner, which delays the first paint:
// the page has nothing to show without the bundle.
const skipRocketLoader = (): Plugin => ({
  name: 'skip-rocket-loader',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html) =>
      html.replaceAll('<script type="module"', '<script type="module" data-cfasync="false"'),
  },
})

// landing.html: index.html with the landing page's first screen already in it
// (src/prerender.tsx), which the Go server sends for "/" to a visitor without
// a session. It paints once the stylesheet is there rather than the bundle.
const LANDING_FILE = 'landing.html'
const landingPage = (): Plugin => {
  let config: ResolvedConfig
  return {
    name: 'landing-page',
    apply: (_config, { command, mode }) => command === 'build' && mode === 'production',
    configResolved(resolved) {
      config = resolved
    },
    async writeBundle({ dir }) {
      const index = path.join(dir!, 'index.html')
      // Storybook's build runs these plugins too, without the app's page.
      if (!existsSync(index)) return
      const server = await createServer({
        configFile: false,
        root: config.root,
        base: config.base,
        define: config.define,
        css: { postcss: config.css.postcss },
        plugins: [react()],
        appType: 'custom',
        logLevel: 'warn',
        optimizeDeps: { noDiscovery: true },
        server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      })
      try {
        const { prerenderLandingPage } = (await server.ssrLoadModule('/src/prerender.tsx')) as {
          prerenderLandingPage: () => string
        }
        const root = '<div id="root">'
        const html = readFileSync(index, 'utf8')
        if (!html.includes(root)) throw new Error(`index.html has no ${root}`)
        writeFileSync(
          path.join(dir!, LANDING_FILE),
          html
            .replace(root, () => root + prerenderLandingPage())
            .replace(
              '<script ',
              `<script data-cfasync="false" src="${config.base}color-scheme.js"></script>\n    <script `,
            ),
        )
      } finally {
        await server.close()
      }
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const base = normalizeBase(env.VITE_BASE_PATH)
  const commit = env.GIT_SHA || git('rev-parse HEAD')
  const version =
    env.APP_VERSION || git('describe --tags --always --dirty') || commit.slice(0, 7) || 'dev'
  const builtAt = new Date().toISOString()

  return {
    base,
    define: {
      __APP_VERSION__: JSON.stringify(version),
      __APP_COMMIT__: JSON.stringify(commit),
      __APP_BUILD_TIME__: JSON.stringify(builtAt),
    },
    // Mantine's PostCSS setup (mantine.dev/guides/vite): rem()/em(), the
    // light-dark and smaller-than/larger-than mixins, and the theme's
    // breakpoints as $mantine-breakpoint-* in CSS modules.
    css: {
      postcss: {
        plugins: [postcssPresetMantine(), postcssSimpleVars({ variables: breakpointCssVariables })],
      },
    },
    plugins: [
      react(),
      jifSchema(),
      glossary(),
      help(),
      blog(),
      versionFile({ version, commit, builtAt }),
      skipRocketLoader(),
      landingPage(),
      VitePWA({
        registerType: 'autoUpdate',
        // The app registers it itself, once the page has settled
        // (src/lib/serviceWorker.ts).
        injectRegister: false,
        manifest: {
          // Keep the existing identity (the default start_url) explicit for navigator.install().
          id: base,
          name: 'Go Juggle',
          short_name: 'Go Juggle',
          description:
            'Siteswap toolbox for jugglers: analyze, generate and visualize juggling patterns.',
          theme_color: '#228be6',
          background_color: '#ffffff',
          display: 'standalone',
          share_target: {
            action: base + 'receive-video',
            method: 'POST',
            enctype: 'multipart/form-data',
            params: {
              url: 'url',
              text: 'text',
              title: 'title',
              files: [
                {
                  name: 'video',
                  accept: ['video/*', 'video/mp4', 'video/webm', 'video/quicktime', 'video/3gpp'],
                },
              ],
            },
          },
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
            },
            {
              src: 'maskable-icon-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'Siteswap Info',
              url: 'apps/info',
              description: 'Analyze a siteswap pattern',
              icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }],
            },
            {
              name: 'Siteswap Game',
              url: 'apps/game',
              description: 'Juggle siteswaps with your keyboard or fingers',
              icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }],
            },
            {
              name: 'Siteswap Generator',
              url: 'apps/generator',
              description: 'Generate siteswap patterns',
              icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }],
            },
          ],
        },
        workbox: {
          // Ship a single sw.js so the Go server can serve it with a fixed
          // route (no hashed workbox-*.js sibling to whitelist).
          inlineWorkboxRuntime: true,
          sourcemap: false,
          // Online, the app is the deployed version; offline, the one this
          // worker cached. So the precache holds only what is safe to serve
          // without asking the server: the hashed /assets/ (every chunk, so
          // a mini app opened offline still has its code), whose names
          // change with their content, and the root's shell and icons.
          // index.html is in it as the offline fallback for page loads,
          // which go to the network first, like the other files a page
          // fetches (runtimeCaching below): a cached copy could be older
          // than the page asking for it.
          globPatterns: ['*.{html,js,svg,png}', 'assets/**/*.{js,css,svg,png,webp,json}'],
          // mockServiceWorker.js is Storybook's mocked API, not the app's.
          // The blog's images are a post's, not the app's: fetched when
          // the post is read (runtimeCaching below). The prerendered landing
          // page is only for a visit that comes from the server.
          globIgnores: [
            'mockServiceWorker.js',
            LANDING_FILE,
            `${BLOG_ASSETS}**`,
            '**/vision_wasm_internal*',
          ],
          // Handlers the generated worker has no place for: web push's
          // push and notificationclick (#224), and the periodic sync that
          // keeps the app icon's badge current (#226).
          importScripts: ['push-sw.js', 'badge-sw.js', 'share-video-sw.js'],
          // The biggest precached file is the Mantine stylesheet, a few
          // hundred KB; this is headroom over workbox's 2 MB default for a
          // chunk that grows, not a licence to precache something huge.
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          // Page loads have their own route (runtimeCaching below): no
          // precached index.html for every page (vite-plugin-pwa's default
          // without this), and not even for "/".
          navigateFallback: null,
          directoryIndex: null,
          // The page's request starts while the worker is still starting up.
          navigationPreload: true,
          runtimeCaching: [
            {
              // Page loads come from the server, so a link to a new page
              // or feature opens the deployed version. Offline, or with no
              // answer within the timeout, the precached index.html runs
              // the cached version instead. Not the API's or media's URLs:
              // those are never the app.
              urlPattern: ({ request, url }) =>
                request.mode === 'navigate' && !/^\/(api|media|static)\//.test(url.pathname),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'pages',
                networkTimeoutSeconds: 3,
                // The functions are copied into sw.js as source, so they
                // can use nothing from here: sw.js sits beside index.html.
                plugins: [
                  {
                    // No page is kept, so the "cached" answer on a timeout
                    // or a network error is always the precached index.html.
                    cacheWillUpdate: async () => null,
                    cachedResponseWillBeUsed: async () =>
                      caches.match(new URL('index.html', location.href).href, {
                        ignoreSearch: true,
                      }),
                  },
                ],
              },
            },
            {
              // The files a page fetches that carry no content hash: the
              // Go WASM module and its loader (fetched on first real use,
              // not precached: ~1.4 MB a visitor who never opens a siteswap
              // tool never needs), the mini apps' data and the landing
              // page's images. From the server, which costs a 304 when
              // unchanged, so a page never gets an older copy than its own
              // code expects; from the cache offline.
              urlPattern: /\/(wasm|data|landing|brand)\//,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'app-files',
                expiration: { maxEntries: 20 },
              },
            },
            {
              // A post's images, kept once seen so the post reads offline.
              // Hashed names, so a cached one is never stale.
              urlPattern: /\/assets\/blog\//,
              handler: 'CacheFirst',
              options: {
                cacheName: 'blog-images',
                expiration: { maxEntries: 200 },
              },
            },
            {
              // Country flags (~300 small SVGs) are too many to precache;
              // cache them as they are requested.
              urlPattern: /\/flags\/.*\.svg$/,
              handler: 'CacheFirst',
              options: {
                cacheName: 'flags',
                expiration: { maxEntries: 400 },
              },
            },
          ],
        },
      }),
    ],
    server: {
      port: Number(env.VITE_PORT) || 5173,
      proxy: {
        '/media/': {
          target: `http://127.0.0.1:${env.VITE_BACKEND_PORT || 8080}`,
          changeOrigin: true,
        },
        '/api': {
          target: `http://127.0.0.1:${env.VITE_BACKEND_PORT || 8080}`,
          changeOrigin: true,
        },
      },
    },
    build: {
      outDir: '../../static/app',
      emptyOutDir: true,
      rolldownOptions: {
        output: {
          // The blog's images in a folder of their own, which the service
          // worker leaves out of its precache.
          assetFileNames: (asset) =>
            asset.originalFileNames.some((file) => file.startsWith(BLOG_IMAGES_SOURCE))
              ? `${BLOG_ASSETS}[name]-[hash][extname]`
              : 'assets/[name]-[hash][extname]',
        },
      },
    },
    test: {
      projects: [
        {
          extends: true,
          test: {
            name: 'unit',
            environment: 'node',
            globals: false,
            // Date tests (local days in reviewSchedule) are written for one
            // zone, so they pass the same wherever they run.
            env: { TZ: 'UTC' },
            include: ['src/**/*.test.ts'],
            setupFiles: ['src/i18n.ts'],
          },
        },
        // Every story as a test, rendered in headless Chromium
        // (`pnpm run test-storybook`).
        {
          extends: true,
          plugins: [
            storybookTest({
              configDir: path.join(path.dirname(fileURLToPath(import.meta.url)), '.storybook'),
              storybookScript: 'pnpm run storybook --no-open',
            }),
          ],
          // Discovering these during a cold run reloads the test iframes.
          optimizeDeps: {
            include: [
              '@mantine/hooks',
              '@phosphor-icons/react/dist/icons/InstagramLogo',
              '@phosphor-icons/react/dist/icons/YoutubeLogo',
              '@phosphor-icons/react/dist/icons/EyeSlash',
            ],
          },
          test: {
            name: 'storybook',
            // One page runs many story files instead of a fresh one per
            // file: per-file setup was about 40% of the run (56s -> 35s
            // locally). .storybook/preview.tsx resets what is global to the
            // page between stories.
            isolate: false,
            browser: {
              enabled: true,
              // Mantine's transitions are instant then (.storybook/preview.tsx).
              provider: playwright({ contextOptions: { reducedMotion: 'reduce' } }),
              headless: true,
              instances: [{ browser: 'chromium' }],
            },
          },
        },
      ],
    },
  }
})
