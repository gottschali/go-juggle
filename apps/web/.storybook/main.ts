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
  // The components manifest behind the MCP server's docs tools (docs-list, docs-show).
  features: { componentsManifest: true },
  // The app's public dir: the MSW worker, the favicon, the datasets.
  staticDirs: ['../public'],
}
export default config
