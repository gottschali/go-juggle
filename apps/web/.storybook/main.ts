import type { StorybookConfig } from '@storybook/react-vite'

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.@(js|jsx|mjs|ts|tsx)'],
  addons: [
    '@chromatic-com/storybook',
    '@storybook/addon-vitest',
    '@storybook/addon-a11y',
    '@storybook/addon-docs',
    '@storybook/addon-mcp',
    'msw-storybook-addon',
  ],
  framework: '@storybook/react-vite',
  // No anonymous usage telemetry: its opt-out banner fills every test run's output.
  core: { disableTelemetry: true },
  features: {
    // The components manifest behind the MCP server's docs tools (docs-list, docs-show).
    componentsManifest: true,
    // An agent's curated review of its UI changes (the MCP review-create tool).
    experimentalReview: true,
  },
  // Props come from the default react-docgen: the docs recommend
  // react-docgen-typescript, but it needs the TypeScript compiler API, which
  // typescript 7 (this workspace's) no longer exports, and it extracts no
  // props at all here.
  // The app's public dir: the MSW worker, the favicon, the datasets.
  staticDirs: ['../public'],
}
export default config
