# ADR 0009: View state in the URL

- Status: accepted
- Date: 2026-12-07
- Issues: #137

## Context

Leaving a page and coming back lost its state. Filter and sort the trick
library, open a trick, press back, and the library remounted with its
defaults. The same happened to Siteswap Info's pattern, the generator's
results and filters, the lists directory and the sort of your own lists.

The pages that did keep something in the URL did it four different ways:
the generator read the URL once into `useState` and an effect rewrote the
whole query; the graph explorer called `setSearchParams` in each handler
(and read props and height without ever writing them back); Siteswap Info
read `?pattern=` and never wrote it; transform and the game wrote a
debounced pattern from an effect. Each page kept two copies of the same
value, the URL and a `useState`, and the bugs were where they disagreed.

The options were:

1. **The URL** (search parameters): back and forward restore each entry's
   own state, links and bookmarks carry it, a reload keeps it.
2. **A client state store** (Zustand, a context): survives an unmount in
   one tab, but not a reload, is not in a link, and back and forward cannot
   restore it, since there is one state rather than one per history entry.
3. **Keeping pages mounted** behind the detail page: restores everything,
   at a cost in memory and routing.
4. **History state** (`navigate(..., { state })`): per entry, but not
   shareable.

## Decision

View state goes in the URL, through [nuqs](https://nuqs.dev) (its React
Router v7 adapter), and through one module of ours,
`apps/web/src/lib/urlState.ts`. Scroll position is restored by React
Router's `<ScrollRestoration />` in the app shell. There is no client
state store.

### Rules

1. **The URL is the only copy.** A page reads a value with
   `useUrlState(name)` and sets it with the setter it returns; it never
   copies it into a `useState`. A field may hold what is being typed until
   it is valid (`useNumberDraft`, an emptied number field), not a second
   copy of the value.
2. **Every parameter has a codec and a default.** The registry in
   `urlState.ts` (`urlParams`) lists every parameter of every page with its
   parser and default. The default is left out of the URL, so a plain page
   has a plain address, and a value that doesn't parse falls back to it. A
   page may start from a different default (`useUrlState('pattern', '531')`)
   but not use a different codec.
3. **Changes replace the history entry; a tab switch pushes one.** Typing,
   filters, sort and page would otherwise make back step through every
   keystroke. A tab is a place to go back to.
4. **Typed text reaches the URL once typing pauses** (`pattern`, `q`: a
   debounce of 300 ms), and every update is throttled to one per 120 ms.
   Browsers rate-limit `history.replaceState` (Safari throws after about
   100 calls in a short window). The value on the page updates at once.
5. **What goes in the URL is what you would want in a shared link**:
   pattern, filters, search, sort, page, page size, tab, view and graph
   mode. Not: whether a dialog is open, a selection of rows, a half-typed
   form, the confirmation to draw a large graph, a game in progress, or a
   place found from the device's location (the PLZ radius filter, which a
   shared link must not give away). Device preferences (the graph's force
   layout, the animator's look) stay in localStorage.
6. **A component used in more than one place takes its state as props.**
   `TrickTable` is the trick library and the trick picker's search dialog;
   the dialog must not write to the URL. Its `view` and `onViewChange`
   props let the library connect it to the URL while the dialog keeps its
   own state. `GeneratorResultsTable` and `PlzTable` work the same way.
7. **The same name means the same thing everywhere**: `pattern` (as the
   "Open in" menu passes it), `q`, `regex`, `sort` (`name`, or `-name`
   descending), `page` (from 1), `size`, `tab`. A filter change takes
   `page` back to 1. A page-specific parameter may reuse a key another page
   uses for something else (`height` is the generator's range and the graph
   explorer's maximum), never on the same page.

Existing links keep working: the generator's, the graph explorer's, the
transformations', the animator's (`?ss=&preset=`) and the library's
`?tag=` parameters are read as before.

### Enforcement

| Rule | How |
|---|---|
| 1. The URL is the only copy | `no-restricted-imports` bans `useSearchParams` from `react-router-dom`, and `nuqs`, outside `urlState.ts`, `urlStateProvider.ts` and Storybook's preview. `local/no-history-api` bans `history.pushState`/`replaceState`. |
| 2, 3, 4, 7. Codec, default, history, debounce, names | The registry: `useUrlState` takes only a name from it, so an unknown name or a different codec is a type error. `urlState.test.ts` checks that every default reads back as written, that only the tab pushes, and that the shared names have one entry each. |
| 6. Shared components take props | `local/url-state-in-pages`: only `src/pages` and the app pages `src/appRegistry.ts` loads may import `useUrlState` (types may be imported anywhere). |
| 5. What belongs in the URL | Not lintable: this record, and review. |
| Back, reload, scroll | `apps/web/e2e/url-state.spec.ts`: Siteswap Info, the generator, PLZ, the trick library, and the scroll position on the way back. |

## Consequences

- nuqs updates the URL with `history.replaceState` directly ("shallow"),
  keeping React Router's history key, so typing in a filter is not a
  navigation and `<ScrollRestoration />` doesn't scroll to the top. The
  flip side: React Router's own `useLocation().search` is not told of
  these updates. Read view state through `useUrlState`, never from the
  router's location.
- A router navigation drops a pending debounced update, so text typed in
  the last 300 ms before following a link may be missing when coming back.
- The generator's results come from a stream, not the URL. The last
  finished search is kept in memory (`useGeneratorStream`): opening the
  generator again with its settings, back from a pattern, shows those
  results again. A reload shows the settings and needs Generate again.
- Storybook renders stories inside nuqs's testing adapter, started from
  the story's `route` query, since its router is a `MemoryRouter`.
- URLs grow with complex filters: the trick library's pattern filter is
  JSON of the fields that narrow, which is long but rare.
