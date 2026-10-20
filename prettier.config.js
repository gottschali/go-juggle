// Formatting for the TypeScript workspace (apps/*, packages/*): `pnpm run
// format` (or `make lint`) writes it, `pnpm run lint` checks it in CI.
//
// The settings are the style the codebase already wrote by a wide margin
// before the one-off reformat of #74, so that commit stayed as small as it
// could. Of the 322 files with imports, 295 quoted them with single quotes
// and 297 left the semicolon off.
export default {
  semi: false,
  singleQuote: true,
  // Wide enough to keep a JSX element's props on one line; the default 80
  // would have rewrapped three times as many lines as 100 does.
  printWidth: 100,
}
