import { defineConfig } from 'i18next-cli'

export default defineConfig({
  locales: ['en'],
  extract: {
    input: 'src/**/*.{js,jsx,mjs,ts,tsx}',
    output: 'src/locales/{{language}}/{{namespace}}.json',
    keySeparator: '.',
  },
})
