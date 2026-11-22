# Go Juggle web app

Instructions for the React frontend (`apps/web`), on top of the root `AGENTS.md`. Tests are in `doc/agents/testing.md`.

## Running it

Frontend development uses the Vite dev server with hot reload, proxying `/api` to the Go backend on :8080.

```bash
cd apps/web && pnpm run dev   # http://localhost:5173 (run `make run` alongside)
```

Storybook shows components in isolation, with the app's providers and theme (`apps/web/.storybook/preview.tsx`) and the API mocked by MSW (`.storybook/msw-handlers.ts`), so it needs no backend. Stories sit next to their component (`Foo.stories.tsx`). `.claude/launch.json` has a `storybook` preview for showing UI changes on a PR.

```bash
cd apps/web && pnpm run storybook        # http://localhost:6006
cd apps/web && pnpm run test-storybook   # every story as a vitest test in headless Chromium
```

## UI patterns

The owner's standing design rules. Check a new or changed screen against them before showing it; they are the feedback that otherwise comes back on every review.

- Easy by default, full control for the expert: the common case needs no settings, and the rest sits one step away (a Filters dialog, an Advanced section, a Graph settings group), not on the page by default.
- Explanations go in tooltips, not in text that always takes room. A field's explanation sits behind an info icon beside its label (`FieldLabel`, `src/components/FieldLabel.tsx`); keep a field's `description` for what the user must know before using it ("Choose a state first"). Give an icon-only control a tooltip saying what it does.
- Link the help for more: a `HelpLink` (question mark, previews the article) beside a heading whose concept has a help article in `src/content/help`.
- Secondary actions go behind a three-dots menu: a `Menu` whose target is an `ActionIcon` with `MoreIcon` and an `aria-label` such as "More actions for 441". Keep one or two primary actions visible; edit, delete, share and the like go in the menu.
- Reuse the app's components rather than writing a variant: `SiteswapLink` for a pattern, `TrickPicker`/`TrickSearchModal` and `TrickTable`/`TrickFilterBar` for finding tricks, `SaveToListMenu`, `ShareButton`, `HelpLink`, `FieldLabel`, `DeleteConfirmModal`. Look one up (Storybook MCP, `src/components`) before building a new one; if it almost fits, extend it.
- The way back from a sub-page is the page title (`MiniAppPage` links it to the app's own page), not a back arrow.
- Optimise for a phone first: check every visible change at the mobile viewport (375 px) before desktop. Rows of badges and actions must wrap rather than squeeze (no truncated "V..." badges), select-like inputs must stay usable with the keyboard open, and touch targets stay finger sized.

## Conventions

- Visible UI changes require user confirmation; verify them in the browser (the e2e setup captures screenshots on failure; `.claude/skills/serve` runs the built app). For a component change, the `storybook` preview in `.claude/launch.json` is usually the quicker way to show it.
- Frontend icons come from `apps/web/src/icons.ts` only, under semantic names (`DeleteIcon`, `PrivateIcon`, ...) (otherwise rejected by lint)
- Frontend colors come from `apps/web/src/colors.ts` only, under semantic names (`dangerColor`, `achievedColor`, ...), likewise. ESLint rejects color literals elsewhere (Mantine color names in `color`/`c`/`bg` props, hex, `rgb()`, palette variables like `var(--mantine-color-gray-6)`); Mantine's own semantic tokens (`dimmed`, `var(--mantine-color-text)`, ...) are fine. CSS uses the `--color-*` variables `colors.ts` registers, which `src/colors.test.ts` checks. Add a new color there.
- Frontend media queries come from `apps/web/src/breakpoints.ts` only, likewise (ESLint's `local/no-media-query-literals`). It is the one list of breakpoints: the Mantine theme (`src/theme.ts`) and PostCSS (`$mantine-breakpoint-*` in CSS modules, through `vite.config.ts`) both read it. For layout prefer responsive style props (`w={{ base: '100%', sm: 220 }}`), `hiddenFrom`/`visibleFrom`, and `@mixin smaller-than $mantine-breakpoint-sm` in a CSS module; `useIsMobile()` / `useMediaQuery(media.below('sm'))` only for a prop CSS cannot reach.
- Frontend Mantine setup follows mantine.dev/guides/vite: `postcss-preset-mantine` + `postcss-simple-vars` (configured inline in `vite.config.ts`), and the layered stylesheets (`styles.layer.css`), so the app's own CSS overrides Mantine's without `!important`. App-wide component conventions go in the theme (`Component.extend` in `src/theme.ts`), not repeated at each call site: below `sm` every `Modal` is a bottom sheet from there. Component default props live in `src/themeDefaults.json`, which the theme and ESLint both read; `local/no-redundant-default-props` rejects (and `--fix` removes) a prop that repeats one, so a call site states only how it differs.
- Frontend query keys come from a `queryOptions()` factory beside the fetcher it calls: `apps/web/src/api/*.ts` exports one `xQueries` object per domain (`trickQueries`, `listQueries`, ...), and the few locally computed or statically hosted datasets export theirs from their own `src/lib` module. Keys are hierarchical, so `invalidateQueries({ queryKey: trickQueries.all() })` reaches every trick read and `trickQueries.allForTrick(id)` one trick's whole subtree. ESLint rejects a literal `queryKey` array (and a literal key passed to `setQueryData`/`getQueryData`) outside those files; `src/api/queryKeys.test.ts` checks each domain stays under one root. The cross-domain refreshes (a practice log, a session ending, a goal, a login) live in `src/lib/invalidate.ts`.
- Blog posts are Markdown files in `src/content/blog/<slug>.md`, their authors in `src/content/blog/authors/<username>.md` (`author: alig`, or `author: [alig, someone]` for a post written together); `src/lib/blogPost.ts` documents the front matter, and the build (`vite.config.ts`'s `blog` plugin) rejects a malformed one. A post is private (a draft, which only the dev server shows, with a badge saying so) until it says `visibility: public` or `unlisted`, and hidden before its `published` day.
- Any of the app's Markdown documents (posts, help, glossary, static pages) can link an app by its registry id, `[the generator](app:generator)` or `(app:info?pattern=441)`, which keeps resolving when the app's path moves, and embed a live siteswap with a fence: ` ```animation `, ` ```ladder ` or ` ```siteswap-info ` around one pattern (`lib/markdown`'s `embedKinds`, rendered by `MarkdownEmbed`). `src/content/content.test.ts` fails on a link to an app that doesn't exist.
- Frontend API types are generated, not hand-written: `apps/web/src/api/types.ts` aliases schemas from the generated `schema.ts`. After changing a request or response struct in `internal/web`, run `make ts-types` and commit the result. The generator (`openapi-typescript`) has its own workspace package, `tools/api-types`, because it prints its output with the TypeScript compiler API and so needs typescript 6 beside it; the other packages typecheck with typescript 7, whose main export is only a version string. Likewise `@gojuggle/eslint-config` declares the typescript 6 that typescript-eslint supports. Nothing takes typescript from the root.
- Accessibility is linted: `@gojuggle/eslint-config`'s `react` config adds `eslint-plugin-jsx-a11y`'s recommended rules plus `control-has-associated-label`, with Mantine's components mapped to the elements they render (`ActionIcon` is a `button`, `TextInput` an `input`, ...), and `apps/web`'s `local/mantine-accessible-name` requires what jsx-a11y cannot see: `aria-label` on every `ActionIcon`, `thumbFromLabel`/`thumbToLabel` on a `RangeSlider`. A field without a visible `label` takes an `aria-label`; a placeholder is not a name. Storybook runs axe on every story with `a11y.test: 'error'`, so a violation fails `pnpm run test-storybook`. Fix the markup rather than disabling a rule; an inline disable is for a false positive only, with the reason after `--`. Put a `Tooltip` outside a `Popover.Target`/`Menu.Target`, not inside it: inside, it takes the target's id and the dropdown loses its name.

## Stories

- Frontend stories: a new or changed component under `src/components` gets a `Foo.stories.tsx` beside it when it has states worth seeing on their own: variants, empty/error/loading, signed in or out, a modal's contents. Pure layout wrappers, one-off page glue and components that only pass data through don't need one. One story per meaningfully different state, from props the real call sites pass; no story-specific harness components. A story needs no setup of its own: providers, CSS and the API come from `.storybook/preview.tsx` and `.storybook/msw-handlers.ts`. When several stories need the same thing, add it there (a provider to the preview, a named handler such as `signedIn` to the handlers) rather than mocking `fetch` or wrapping providers in the story. Shared example data (a trick, tags, lists) lives in `msw-handlers.ts` too, exported for stories to pass as args. Mocks are written with the `http` that `msw-handlers.ts` exports (`openapi-msw` over the generated `schema.ts`), not msw's own: a path, method, request body or response the API doesn't have is a type error, so after `make ts-types` the typecheck points at every mock the API change broke. Write the route as in the spec (`'/tricks/{id}/tags/{tagId}'`, no `/api/v1`) and answer with `response(200).json(...)`; an error is `response('default').json({ type: 'about:blank', detail }, { status })`. Stories an agent writes carry `tags: ['ai-generated']`.
- Stories are also what agents learn the components from (the Storybook MCP's `docs-show`), so write them for that. Each story shows one concept: a story per state, not a grid of every size and variant. Give each a JSDoc comment saying when you would use what it shows, not restating its args ("From a Save to list menu: the list is created and the item put on it."). The component's own JSDoc, above its export, says what it is for and what to use instead where that is easy to confuse. Both end up in the manifest.
- Frontend play functions only where they assert something rendering alone doesn't: an interaction's result (`onChange` called, a panel opened), an aria state, async MSW data arriving (`findBy*`), a portal's content (query `canvasElement.ownerDocument.body`). A variant story that only renders needs none, since rendering it is already the test. Take `canvas` and `userEvent` from the play arguments and `expect`/`fn`/`within` from `storybook/test`.
- Stories or e2e: a component's states and interactions are stories, mocked and fast. Anything that needs the real server, the database, routing across pages, or a cookie surviving a reload is a Playwright test in `apps/web/e2e`. Don't add an e2e test for something a story can show.

## Mantine docs for agents

`.mcp.json` registers Mantine's MCP server (`@mantine/mcp-server`: component props, hook signatures, guides), and `.claude/skills/mantine-{form,combobox,custom-components}` are Mantine's own skills, installed with `npx skills add mantinedev/skills` and pinned in `skills-lock.json` (`npx skills update -p` refreshes them). The whole documentation as plain text is at https://mantine.dev/llms.txt. Check a Mantine API there rather than from memory: the app is on Mantine 9.

## Storybook MCP for agents

`.mcp.json` also registers Storybook's MCP server (`@storybook/addon-mcp`) as `storybook`, at `http://localhost:6006/mcp`. It only answers while Storybook runs (`cd apps/web && pnpm run storybook`, or the `storybook` preview in `.claude/launch.json`), so start it before UI work. Mantine's own components are documented by the `mantine` server; the `storybook` server knows the app's components, from their stories and JSDoc.

- Before using one of the app's components, look it up with `docs-list` and `docs-show`, and pass it only props shown there or in its stories. A story's name may not match a prop's name.
- `get-storybook-story-instructions` before writing or changing a story, then the story conventions under Stories.
- `stories-find-by-component` lists the stories that render a component you changed; `test-run` runs them, including accessibility checks. `pnpm run test-storybook` runs every story.
- `stories-preview` gives links to the changed stories: include them when asking the user to confirm a visible change. After a UI change touching several components, `review-create` puts a curated review of the affected stories in Storybook (agentic review, `experimentalReview` in `.storybook/main.ts`); link it in the PR.
- `stories-changed` lists the stories your uncommitted changes affect (Storybook's change detection, from `git diff`).
