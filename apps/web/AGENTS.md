# Go Juggle web app

Instructions for the React frontend (`apps/web`), on top of the root `AGENTS.md`. Tests are in `doc/agents/testing.md`.

- Mini apps are registered in `src/appRegistry.ts`, which holds a loader per app so each page is its own chunk.
- `apps/web/scripts/check-bundle-size.mjs` keeps the first load within budget.
- E2E tests in `apps/web/e2e/` (Playwright).

## Running it

Frontend development uses the Vite dev server with hot reload, proxying `/api` to the Go backend on :8080 (`VITE_BACKEND_PORT` for another).

```bash
make dev   # the database, the Go server and Vite together: http://localhost:5173
```

`.claude/launch.json` has it as the `dev` preview.

Storybook shows components in isolation, with the app's providers and theme (`apps/web/.storybook/preview.tsx`) and the API mocked by MSW (`.storybook/msw-handlers.ts`), so it needs no backend. Stories sit next to their component (`Foo.stories.tsx`). `.claude/launch.json` has a `storybook` preview for showing UI changes on a PR.

```bash
cd apps/web && pnpm run storybook        # http://localhost:6006
cd apps/web && pnpm run test-storybook   # every story as a vitest test in headless Chromium
```

## UI patterns

The owner's standing design rules. Check a new or changed screen against them before showing it; they are the feedback that otherwise comes back on every review.

- Use standard mantine patterns.
  when needed consider `useCombobox` or rolling a custom component.
- Enough contrast.
- Apply the [UI review checklist](https://gist.github.com/birep/bb865b2799d3f86d55fde62d7911afbb) to visible changes.
  - Use spacing and type to group related controls.
  - Use badges very sparingly
  - Use text or an icon with a tooltip for routine metadata.
  - Explain routine outcomes in plain text, and use the same wording for the same consequence.
  - A completion check needs an accessible name. Omit duplicate visible status labels, decorative icons, taglines, and copy that repeats a control.
- Use an overflow menu for secondary row actions (`ActionIcon` with `MoreIcon`). Name its trigger for the record, and label each command with its verb. Align repeated actions consistently across rows. Keep sorting controls together and show them only in views they affect. A display choice must preserve the underlying data.
- Easy by default, full control for the expert: the common case needs no settings, and the rest sits one step away (a Filters dialog, an Advanced section, a Graph settings group), not on the page by default.
- Explanations go in tooltips, not in text that always takes room. A field's explanation sits behind an info icon beside its label (`FieldLabel`, `src/components/FieldLabel.tsx`); keep a field's `description` for what the user must know before using it ("Choose a state first"). Give an icon-only control a tooltip saying what it does.
- Link the help for more: a `HelpLink` (question mark, previews the article) beside a heading whose concept has a help article in `src/content/help`.
- Reuse the app's components rather than writing a variant: `SiteswapLink` for a pattern, `TrickPicker`/`TrickSearchModal` and `TrickTable`/`TrickFilterBar` for finding tricks, `SaveToListMenu`, `ShareButton`, `HelpLink`, `FieldLabel`, `DeleteConfirmModal`. Look one up (Storybook MCP, `src/components`) before building a new one; if it almost fits, extend it.
- Optimise for a phone first: check every visible change at the mobile viewport (375 px) before desktop. Rows of badges and actions must wrap rather than squeeze (no truncated "V..." badges), select-like inputs must stay usable with the keyboard open, and touch targets stay finger sized.

## Conventions

- Visible UI changes require user confirmation; verify them in the browser (the e2e setup captures screenshots on failure; `make serve` runs the built app). For a component change, the `storybook` preview in `.claude/launch.json` is usually the quicker way to show it.
- UI text lives only in `src/locales/en/translation.json`, read with `t('area.key')` (react-i18next), never as an inline default. Keys are grouped by feature area (`tricks`, `practice`, `lists`, ...), with a subgroup per component in the large areas, and `common` for text several areas share. Name a key by a few words of its text (`tricks.archive.empty`). `src/i18next.d.ts` types the keys, so a missing one fails the typecheck. Keep interpolation names off i18next's own options (`context`, `count` only for plurals). `?i18n=both` on any page shows each text with its key (`?i18n=keys` the keys alone, `?i18n=off` back to normal); text without a key there was never translated.
- Frontend icons come from `apps/web/src/icons.ts` only, under semantic names (`DeleteIcon`, `PrivateIcon`, ...) (otherwise rejected by lint). Sets of icons looked up by key (a list's icon, a prop's) are in `iconSets.ts` instead: an object of icons is bundled whole, and `icons.ts` is in the entry chunk
- Every page downloads the entry chunk before it shows anything, so what `main.tsx`, `App.tsx` and `HomePage.tsx` import directly is kept small: dialogs and page content go through `lazy()`, parts of a long page below the first screen through `WhenNear`. `pnpm run size` checks its budget. The first screen of the landing page and of each mini app (its title and description, read from the registry) is prerendered into an HTML file of its own (`src/prerender.tsx`), `/help` and `/blog` whole, which the server sends for its path; change the shell in `PrerenderedShell.tsx` and `App.tsx` together (`e2e/prerender.spec.ts` checks that nothing moves). The build's own steps for this are in `vite/startup.ts`
- A phone runs this code several times slower than a laptop, and a task over 50 ms keeps it from answering a tap. So a module does no work on import (a date format comes from `lazyDateFormat`), a hook that can read its value on the first render does (`getInitialValueInEffect: false`: there is no server rendering, and the effect renders everything twice), what is closed is not mounted (`LazyModal` for a dialog in a header or in rows, `HoverPreview` or `LazyTooltip` for what a page has many of; dropdowns do so through the theme), what the first render needs is loaded before it (`ready` in `main.tsx`), and a long calculation goes to a worker (`buildPreview.worker.ts`). What loads later keeps its room meanwhile, so nothing below it moves
- Frontend colors come from `apps/web/src/colors.ts` only, under semantic names (`dangerColor`, `achievedColor`, ...), likewise. The linter rejects color literals elsewhere (Mantine color names in `color`/`c`/`bg` props, hex, `rgb()`, palette variables like `var(--mantine-color-gray-6)`); Mantine's own semantic tokens (`dimmed`, `var(--mantine-color-text)`, ...) are fine. CSS uses the `--color-*` variables `colors.ts` registers, which `src/colors.test.ts` checks. Add a new color there.
- Frontend media queries come from `apps/web/src/breakpoints.ts` only, likewise (`local/no-media-query-literals`). It is the one list of breakpoints: the Mantine theme (`src/theme.ts`) and PostCSS (`$mantine-breakpoint-*` in CSS modules, through `vite.config.ts`) both read it. For layout prefer responsive style props (`w={{ base: '100%', sm: 220 }}`), `hiddenFrom`/`visibleFrom`, and `@mixin smaller-than $mantine-breakpoint-sm` in a CSS module; `useIsMobile()` / `useMediaQuery(media.below('sm'))` only for a prop CSS cannot reach.
- Frontend query keys come from a `queryOptions()` factory beside the fetcher it calls: `apps/web/src/api/*.ts` exports one `xQueries` object per domain (`trickQueries`, `listQueries`, ...), and the few locally computed or statically hosted datasets export theirs from their own `src/lib` module. Keys are hierarchical, so `invalidateQueries({ queryKey: trickQueries.all() })` reaches every trick read and `trickQueries.allForTrick(id)` one trick's whole subtree. The linter rejects a literal `queryKey` array (and a literal key passed to `setQueryData`/`getQueryData`) outside those files; `src/api/queryKeys.test.ts` checks each domain stays under one root. The cross-domain refreshes (a practice log, a session ending, a goal, a login) live in `src/lib/invalidate.ts`.
- A page's view state (pattern, filters, search, sort, page, tab, view) lives in the URL, through `useUrlState` from `src/lib/urlState.ts` (`doc/adr/0009-url-view-state.md`): add the parameter to its registry (`urlParams`, with a codec and a default, under a shared name such as `pattern`, `q`, `sort`, `page`, `size`, `tab` where one fits) and read and set it there, never into a `useState` copy. Only page files use it (`src/pages`, the app pages `src/appRegistry.ts` loads); a shared component such as `TrickTable` takes its state as props. Lint rejects `useSearchParams`, a `nuqs` import outside that module, `history.pushState`/`replaceState`, and `useUrlState` in a component (`local/url-state-in-pages`). Dialogs, selections, half-typed forms and device preferences stay out of the URL.
- Blog posts are Markdown files in `src/content/blog/<slug>.md`, their author IDs, credited names, and for a guest an optional picture (`avatar`) and line about them (`bio`) in `src/content/blog/authors.ts` (`author: alig`, or `author: [alig, someone]` for a post written together), and their images in `src/content/blog/images/<slug>/` (an optional cover, `image:` with `imageAlt:` and optionally `imageCredit:`, and `![alt](images/<slug>/x.webp)` in the text, bundled with a hashed name and kept out of the service worker's precache). A build writes `blog-previews.json`, from which the Go server writes a post's link preview tags (title, summary, cover) into its page (`internal/web/preview.go`); `src/lib/blogPost.ts` documents the front matter, and the build (`vite.config.ts`'s `blog` plugin) rejects a malformed one. A post is private (a draft, which only the dev server shows, with a badge saying so) until it says `visibility: public` or `unlisted`. Outside the dev server, posts are hidden before their `published` day. The dev blog index also shows unlisted posts with an Unlisted badge. Use `pnpm run dev` for previews. `make serve` serves a production build. A public post's `notify` puts it in the header's bell for two weeks (dismissed in localStorage), and `related` lists pages to read next. For a guest submission, take a Markdown file or shared document, images with credits, and the name to use in the byline. Add front matter and an author record, set `profileUsername` if the guest wants to link an account, and share a rendered preview for review. The author ID stays fixed when the account username changes. The legacy author URL resolves to the public profile when available and lists the author’s posts otherwise. A public profile lists only published public posts. `content.test.ts` fails on a related page that doesn't exist.
- Any of the app's Markdown documents (posts, help, glossary, static pages) can link an app by its registry id, `[the generator](app:generator)` or `(app:info?pattern=441)`, which keeps resolving when the app's path moves, cite a source with a footnote (`text[^boyce]`, then `[^boyce]: Jack Boyce, [Notes on ...](https://...), 2025.`, listed under Notes at the end; `marked-footnote`), set a passage apart in a callout as GitHub writes its alerts (`> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]` or `[!CAUTION]` on a block quote's first line, optionally followed by a title of its own such as `> [!TIP] Try it`; any Markdown inside, an embed included), embed a live siteswap with a fence: ` ```animation `, ` ```animator `, ` ```ladder `, ` ```causal `, ` ```siteswap-info ` or ` ```swaps ` around one pattern, or ` ```rearrange ` around throws to put in an order that juggles (`lib/markdown`'s `embedKinds`, rendered by `MarkdownEmbed`; ` ```animator prop=club dwell=90 ` starts the 3D animator on clubs and a long dwell, ` ```swaps frozen=true ` leaves out the field for another pattern), and name a pattern in the text with `[531](siteswap:531)` (a link to its info page, its animation on hover). `src/content/content.test.ts` fails on a link to an app that doesn't exist.
- Frontend API types are generated, not hand-written: `apps/web/src/api/types.ts` aliases schemas from the generated `schema.ts`. After changing a request or response struct in `internal/web`, run `make ts-types` and commit the result. The generator (`openapi-typescript`) has its own workspace package, `tools/api-types`, because it prints its output with the TypeScript compiler API and so needs typescript 6 beside it; the other packages typecheck with typescript 7, whose main export is only a version string. Nothing takes typescript from the root.
- Accessibility is linted: the root `.oxlintrc.json` turns on oxlint's jsx-a11y. Fix the markup rather than disabling a rule; an inline disable is for a false positive only, with the reason after `--`. Put a `Tooltip` outside a `Popover.Target`/`Menu.Target`, not inside it: inside, it takes the target's id and the dropdown loses its name.

## Stories

- Frontend stories: a new or changed component under `src/components` gets a `Foo.stories.tsx` beside it when it has states worth seeing on their own: variants, empty/error/loading, signed in or out, a modal's contents. Pure layout wrappers, one-off page glue and components that only pass data through don't need one. One story per meaningfully different state, from props the real call sites pass; no story-specific harness components. A story needs no setup of its own: providers, CSS and the API come from `.storybook/preview.tsx` and `.storybook/msw-handlers.ts`. When several stories need the same thing, add it there (a provider to the preview, a named handler such as `signedIn` to the handlers) rather than mocking `fetch` or wrapping providers in the story. Shared example data (a trick, tags, lists) lives in `msw-handlers.ts` too, exported for stories to pass as args. Mocks are written with the `http` that `msw-handlers.ts` exports (`openapi-msw` over the generated `schema.ts`), not msw's own: a path, method, request body or response the API doesn't have is a type error, so after `make ts-types` the typecheck points at every mock the API change broke. Write the route as in the spec (`'/tricks/{id}/tags/{tagId}'`, no `/api/v1`) and answer with `response(200).json(...)`; an error is `response('default').json({ type: 'about:blank', detail }, { status })`. Stories an agent writes carry `tags: ['ai-generated']`.
- Stories are also what agents learn the components from (the Storybook MCP's `docs-show`), so write them for that. Each story shows one concept: a story per state, not a grid of every size and variant. Give each a JSDoc comment saying when you would use what it shows, not restating its args ("From a Save to list menu: the list is created and the item put on it."). The component's own JSDoc, above its export, says what it is for and what to use instead where that is easy to confuse. Both end up in the manifest.
- Frontend play functions only where they assert something rendering alone doesn't: an interaction's result (`onChange` called, a panel opened), an aria state, async MSW data arriving (`findBy*`), a portal's content (query `canvasElement.ownerDocument.body`). A variant story that only renders needs none, since rendering it is already the test. Take `canvas` and `userEvent` from the play arguments and `expect`/`fn`/`within` from `storybook/test`.
- Stories or e2e: a component's states and interactions are stories, mocked and fast. Anything that needs the real server, the database, routing across pages, or a cookie surviving a reload is a Playwright test in `apps/web/e2e`. Don't add an e2e test for something a story can show.

## Web platform guidance for agents

Use the [Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance) skill for browser APIs, CSS, accessibility, and frontend performance. Apply its browser support guidance alongside this app's Mantine conventions.

Install the project skill from the repository root in a fresh checkout:

```bash
DISABLE_TELEMETRY=1 pnpm dlx skills@1.7.4 add GoogleChrome/modern-web-guidance --skill modern-web-guidance --agent codex claude-code --yes
```

## Mantine docs for agents

`.mcp.json` registers Mantine's MCP server (`@mantine/mcp-server`: component props, hook signatures, guides), and `.claude/skills/mantine-{form,combobox,custom-components}` are Mantine's own skills, installed with `npx skills add mantinedev/skills` and pinned in `skills-lock.json` (`npx skills update -p` refreshes them). The whole documentation as plain text is at https://mantine.dev/llms.txt. Check a Mantine API there rather than from memory: the app is on Mantine 9.

## Storybook MCP for agents

`.mcp.json` also registers Storybook's MCP server (`@storybook/addon-mcp`) as `storybook`, at `http://localhost:6006/mcp`. It only answers while Storybook runs (`cd apps/web && pnpm run storybook`, or the `storybook` preview in `.claude/launch.json`), so start it before UI work. Mantine's own components are documented by the `mantine` server; the `storybook` server knows the app's components, from their stories and JSDoc.

- Before using one of the app's components, look it up with `docs-list` and `docs-show`, and pass it only props shown there or in its stories. A story's name may not match a prop's name.
- `get-storybook-story-instructions` before writing or changing a story, then the story conventions under Stories.
- `stories-find-by-component` lists the stories that render a component you changed; `test-run` runs them, including accessibility checks. `pnpm run test-storybook` runs every story.
- `stories-preview` gives links to the changed stories: include them when asking the user to confirm a visible change. After a UI change touching several components, `review-create` puts a curated review of the affected stories in Storybook (agentic review, `experimentalReview` in `.storybook/main.ts`); link it in the PR.
- `stories-changed` lists the stories your uncommitted changes affect (Storybook's change detection, from `git diff`).
